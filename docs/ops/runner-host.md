# Runner host

Use one Runner per Docker Engine. Keep the web Application's `NUXT_RUNNER_*` variables unset until the [gVisor acceptance gate](#gvisor-acceptance-gate) passes. Deploy the Runner Compose service before attaching the Application.

## Prerequisites

- Ubuntu or Debian with systemd, Linux 5.9+ on x86_64 or arm64, Docker Engine with API 1.47+ and CPU, memory and PID limits, and Docker Compose v2 or newer.
- Dokploy with its single-node Swarm and `dokploy-network`. For a new installation, [set up the database and web Application](../deploy.md#set-up-dokploy) first.
- A trusted checkout of `startodel/startodel` at the revision to deploy. Run commands from its root against the local Engine. Use root for host setup and a trusted user with Docker socket access for verification. Socket access grants host privileges.

```sh
uname -mr
docker version
docker compose version
docker node ls
```

Expect one ready, active manager. On 2026-12-14 de2 ran Ubuntu 26.04.1, Linux 7.0.0-22 x86_64, Docker 29.9.2, Compose 5.6.1 and cgroup v2 with the systemd driver.

## Install gVisor and register runsc

Before the first install, back up Docker's configuration as root. If the file is absent, record that for rollback. Run the [setup script](../../ops/runner/setup-host.sh).

```sh
if [ -f /etc/docker/daemon.json ]; then
  cp -an /etc/docker/daemon.json /root/daemon.json.before-runsc
fi
bash ops/runner/setup-host.sh
```

The script also pre-pulls the sandbox image and prints `DOCKER_SOCKET_GID`. Rerunning it on a configured host reports no changes and skips APT updates and Docker reloads.

### Manual installation

For a fresh host, these are the equivalent commands in a root Bash shell. Use the [gVisor release repository](https://gvisor.dev/docs/user_guide/install/). Ubuntu universe ships an older package (`0.0~20240729.0-7`). Install missing prerequisites with `apt-get update && apt-get install -y ca-certificates curl gnupg`.

```bash
set -euo pipefail
export NEEDRESTART_MODE=l
keyring=/usr/share/keyrings/gvisor-archive-keyring.gpg
repo=https://storage.googleapis.com/gvisor/releases
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
curl -fsSL https://gvisor.dev/archive.key -o "$tmp/archive.key"
gpg --homedir "$tmp" --batch --dearmor -o "$tmp/key.gpg" "$tmp/archive.key"
fingerprint=$(gpg --homedir "$tmp" --batch --with-colons --show-keys "$tmp/key.gpg" |
  awk -F: '$1 == "pub" { primary = 1 } primary && $1 == "fpr" { print $10; primary = 0 }')
[[ $fingerprint == 6F1DF85E3A71C24918E727D56FC6D554E32BD943 ]] || exit 1
install -m 0644 "$tmp/key.gpg" "$keyring"
echo "deb [arch=$(dpkg --print-architecture) signed-by=$keyring] $repo release main" > /etc/apt/sources.list.d/gvisor.list
apt-get update
version=$(apt-cache madison runsc | awk -v repo="$repo" '$5 == repo && $6 == "release/main" { print $3; exit }')
[[ -n $version ]] || exit 1
apt-get install -y "runsc=$version"
docker info --format '{{json .Runtimes}}'
```

When `/etc/docker/daemon.json` exists, the package merges the runtime into it, saves the previous file as `daemon.json~` and reloads Docker. Otherwise it skips registration. **Only if `runsc` is missing from Runtimes**, run the following as root.

```sh
runsc install --clobber=false
systemctl reload docker
docker info --format '{{json .Runtimes}}'
```

If `runsc` is still missing, stop and check `/etc/docker/daemon.json` and `journalctl -u docker`. A restart is a manual decision that can interrupt other services.

## Image pre-pull list

The only sandbox image is the multi-platform `node-26` image. For manual setup, pull it now. Neither the Runner nor its proxy can pull a missing image.

```sh
docker pull node:26.15.0-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f
```

For an update, change the digest together in the [Runner Dockerfile](../../apps/runner/Dockerfile) and [sandbox policy](../../apps/runner/src/policy.ts). Update both image references here and the pull command in [CI](../../.github/workflows/ci.yml). Both host scripts read the Dockerfile. Pre-pull the new digest, repeat verification and the gVisor gate, then select [**Deploy**](#dokploy-compose-service) for the tested revision.

## Verification

```sh
runsc --version
docker info --format '{{json .Runtimes}}'
stat -c %g /var/run/docker.sock
bash ops/runner/smoke-test.sh
```

Check for `runsc` and record the numeric socket GID. On de2 these were `release-20261207.4` and `987`. The [smoke test](../../ops/runner/smoke-test.sh) must print `v26.15.0`, a release ending in `-gvisor` (`4.19.0-gvisor` on de2) and `ENETUNREACH` with no external interface.

## gVisor acceptance gate

Run on the target host before enabling `node-26` and after every image or runtime change. Use a root shell with access to `/var/run/docker.sock` so it can remove the root-owned `node_modules` from the disposable copy of `HEAD`. Node.js and pnpm run inside the container. Leave `RUNNER_TEST_ALLOW_RUNC` unset.

```bash
(
  set -euo pipefail
  gate=$(mktemp -d)
  trap 'rm -rf "$gate"' EXIT
  git archive HEAD | tar -x -C "$gate"
  docker run --rm -v "$gate":/w -w /w -v /var/run/docker.sock:/var/run/docker.sock \
    -e RUNNER_TEST_ENGINE=unix:///var/run/docker.sock \
    node:26.15.0-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f \
    sh -c 'npm install --global pnpm@12.23.0 && pnpm install --frozen-lockfile && pnpm exec vp test run apps/runner/test/integration.test.ts --reporter=verbose'
)
```

Require `Running Runner integration and Node compatibility under runsc` and **all tests passing with zero skips**. The suite covers network isolation, hidden marker confidentiality in procfs, resource limits and accounting, proxy restrictions, workers, files, child processes, loopback HTTP and event loop ordering. Keep the Runner disabled if any test fails or skips. Neither the smoke test nor CI's runc result satisfies this gate.

### gVisor resource accounting

On de2 (2026-12-14), Node under `runsc` used 33–36 cgroup PIDs at idle (including gVisor threads) and about 2 per child. Under `runc` it used 7 at idle and 1 per child. For similar headroom, the Runner sets the cgroup limit to `38 + 2 * max(0, pids - 7)` under `runsc` and `pids` under `runc`. At the limit, `spawn` threw `ENOMEM` under `runsc` and emitted `EAGAIN` under `runc`.

Peak memory included gVisor overhead. A trivial run reported about 146 MB of the 256 MiB cap, and an 80 MB allocation brought the peak to about 225 MB.

## Dokploy Compose service

For Runner updates, use **Deploy** to pull the configured branch (`main`). **Redeploy** rebuilds the existing checkout without pulling new code.

1. Create a **Compose service** of type `docker-compose`. Select **GitHub**, `startodel/startodel`, branch `main`, compose path `./apps/runner/compose.yaml`. The [Compose file](../../apps/runner/compose.yaml) resolves both build contexts to `apps/runner`.
2. Leave domains empty, publish no ports and turn off **Isolated Deployment**, **Randomize** and **Autodeploy**. Deploy manually so each image change passes the gate first. In Dokploy v0.31.7, a Compose service without a domain stays off `dokploy-network`.
3. Generate a dedicated secret privately with `openssl rand -hex 32`. In the **Environment** tab set `RUNNER_SECRET` to that value and `DOCKER_SOCKET_GID` to the recorded GID. Optional `RUNNER_CONCURRENCY` defaults to 2 concurrent runs, shared by learn and author requests. `RUNNER_PER_MINUTE` is the cap per subject and defaults to 60. Each User has a learn subject and an author subject, so the Runner counts them apart. Set `RUNNER_PER_MINUTE` to at least `NUXT_RUNNER_AUTHOR_PER_MINUTE` (60). A service left at the previous value of 10 rejects author runs after 10 per minute even when the app allows 60. An image from before this default already reads the variable: set it and recreate the container. A rebuild is unnecessary when the variable is set.
4. Save and select **Deploy**. Wait for both containers to run and check their networks before changing the Application.

```sh
docker network inspect startodel-runner --format '{{.Driver}} {{.Internal}} {{.Attachable}}'
docker ps --format '{{.Names}} {{.Networks}}'
```

Expect `overlay true true`. Only `runner` (0.5 CPU, 256 MiB) joins this overlay from Compose. It shares the internal `engine` bridge with `runner-proxy` (0.5 CPU, 128 MiB). Only the proxy mounts the Docker socket. It filters requests against the sandbox policy. Keep both services unprivileged and budget separately for each sandbox.

## Web Application network and environment

In Dokploy v0.31.7, **Advanced > Swarm Settings > Network** (`networkSwarm`) replaces the entire default network list. The web service update fails if the overlay does not exist yet. Set the web Application's Network to the following list, keeping `dokploy-network` for Traefik to serve the public domain.

```json
[{ "Target": "dokploy-network" }, { "Target": "startodel-runner" }]
```

Dokploy stores the web Application's environment variables in encrypted form. Change them only through the Dokploy UI or API. Never edit them directly in the database.

In its **Environment** tab, set `NUXT_RUNNER_URL=http://runner:8080` and `NUXT_RUNNER_SECRET` to the same secret as `RUNNER_SECRET`. Set `NUXT_RUNNER_CONCURRENCY` to the same value as `RUNNER_CONCURRENCY`. Set `NUXT_RUNNER_PER_MINUTE` for learner Run and Check (default 10) and `NUXT_RUNNER_AUTHOR_PER_MINUTE` for author verification (default 60). Keep `RUNNER_PER_MINUTE` at least as high as the author budget. Save and redeploy. Confirm the public `/api/health` still returns `{"ok":true,"db":"up"}`.

## End-to-end check from the web container

Once the rollout settles, find the Application's service name with `docker service ls` and substitute it for the de2 example below. The check reads the secret inside the container.

```sh
app=startodel-web-qfkit8
web=$(docker ps -q --filter "label=com.docker.swarm.service.name=$app" | head -n 1)
docker exec -i "$web" node --input-type=module - <<'NODE'
import assert from "node:assert/strict";
const { NUXT_RUNNER_URL: url, NUXT_RUNNER_SECRET: secret } = process.env;
assert.equal(url, "http://runner:8080");
assert.ok(secret);
const headers = { Authorization: "Bearer " + secret };
const health = await fetch(url + "/v1/health", { headers });
assert.equal(health.status, 200);
assert.equal((await health.json()).ready, true);
const response = await fetch(url + "/v1/runs", {
  method: "POST",
  headers: { ...headers, "Content-Type": "application/json", "X-Runner-Subject": "ops-smoke" },
  body: JSON.stringify({
    runtime: "node-26", version: "26.15.0", stdin: "",
    files: [{ path: "main.js", content: "console.log(process.version, require('node:os').release())" }]
  })
});
assert.equal(response.status, 200);
const run = await response.json();
assert.equal(run.status, "ok");
assert.equal(run.exitCode, 0);
assert.match(run.stdout.trim(), /^v26\.15\.0 .+-gvisor$/);
console.log(run.stdout.trim());
NODE
```

Expect exit code 0 and `v26.15.0` with the gVisor release. A 401 indicates a secret mismatch. For a 503 on health, check the proxy logs, socket GID, runtime and local image.

## Rollback

1. Clear the web Application's Network (restore `networkSwarm` to `null`) and remove all `NUXT_RUNNER_*` variables through the [Dokploy UI or API](#web-application-network-and-environment). Redeploy and verify public health.
2. Stop and delete the Runner Compose service. If the overlay remains, run `docker network rm startodel-runner`.
3. To undo host setup, ensure no other workloads need `runsc`. As root, restore the backup below. If the file was originally absent, replace the copy command with `rm /etc/docker/daemon.json`. Preserve any unrelated changes made since setup.

```sh
cp -a /root/daemon.json.before-runsc /etc/docker/daemon.json
systemctl reload docker
docker info --format '{{json .Runtimes}}'
```

Once `runsc` disappears from Runtimes, remove the package.

```sh
apt-get remove runsc
```
