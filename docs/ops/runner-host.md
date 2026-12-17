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

The script also pre-pulls both sandbox images and prints `DOCKER_SOCKET_GID`. Rerunning it on a configured host reports no changes and skips APT updates and Docker reloads.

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

Both official images use multi-platform index digests. The Runner and its proxy cannot pull missing images. The [Runner Compose deployment](../../apps/runner/compose.yaml) pulls both exact pins automatically. To stage a pin change for the mandatory host acceptance gate before deployment, pull the [shared list](../../ops/runner/images.sh) on that host:

```sh
docker pull node:26.15.0-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f
docker pull python:3.15.3-slim-bookworm@sha256:703fe652e2a2e47adbeaad9e7513221004a80f013c7c2e01a5ddccf2854c43cc
```

For an update, resolve the official versioned tag with `docker buildx imagetools inspect` and record the index digest covering amd64 and arm64. Change the version and pin together in [core](../../packages/core/src/runner.ts), the [Runner copy](../../apps/runner/src/contract.ts), the shared list, both Compose image services and this runbook. For Node also update the [Runner Dockerfile](../../apps/runner/Dockerfile) and the workspace version. Update version checks, guide, skills and ADRs. CI, setup and smoke tests use the shared list. Pre-pull both pins, repeat verification and the acceptance gate, then deploy the tested Runner revision before updating the web app. Health requires both images.

## Verification

```sh
runsc --version
docker info --format '{{json .Runtimes}}'
stat -c %g /var/run/docker.sock
bash ops/runner/smoke-test.sh
```

Check for `runsc` and record the numeric socket GID. On de2 these were `release-20261207.4` and `987`. The [smoke test](../../ops/runner/smoke-test.sh) must print Node `v26.15.0` and Python `3.15.3`, each with a release ending in `-gvisor` and `ENETUNREACH` with no external interface. It also checks stdin and both passing and failing unittest results through the Python supervisor.

## gVisor acceptance gate

Run on the target host before enabling either runtime and after every image or runtime change. Use a clean, trusted revision and a root shell with access to the local Engine so the script can remove the root-owned `node_modules` from its disposable copy of `HEAD`. Leave `RUNNER_TEST_ALLOW_RUNC` unset.

```sh
bash ops/runner/acceptance-test.sh
```

The [test driver](../../ops/runner/acceptance-test.sh) installs dependencies in a temporary Node container with socket access. Only the test driver needs that access. It runs the proxy and Runner integration tests against the host Engine. Require `Running Runner integration for Node and Python under runsc` and **all tests passing with zero skips**. The suites cover network isolation, hidden marker confidentiality in procfs, resource limits and accounting, proxy restrictions, Node workers with default options in both `run` and `test`, files, child processes, loopback HTTP, event loop ordering, Python imports and unittest Checks. Record Python peak bytes and the child count at the PID limit. Keep the revision disabled on any failure or skip. The smoke test and CI's runc result alone cannot satisfy this gate.

### gVisor resource accounting

On de2 (2026-12-14), Node under `runsc` used 33–36 cgroup PIDs at idle (including gVisor threads) and about 2 per child. Under `runc` it used 7 at idle and 1 per child. For similar headroom, the Runner sets the cgroup limit to `38 + 2 * max(0, pids - 7)` under `runsc` and `pids` under `runc`. At the limit, `spawn` threw `ENOMEM` under `runsc` and emitted `EAGAIN` under `runc`.

Peak memory included gVisor overhead. A trivial run reported about 146 MB of the 256 MiB cap, and an 80 MB allocation brought the peak to about 225 MB.

Python uses the same PID formula and 256 MiB budget. With no active run there is no sandbox. Local CPython 3.15.3 samples outside Docker used about 27 MiB summed RSS (17 MiB proportional set size) for a supervisor and script, and 70 MiB summed RSS (37 MiB proportional set size) for a three-file Check. The Check had four processes at peak, comprising the supervisor, preloaded interpreter, one forked unittest worker and one learner subprocess. The short-lived request writer exits before the learner starts. RSS counts shared pages multiple times. These measurements exclude gVisor. Repeat the gate on the target host and use the cgroup results for capacity planning.

For 5 to 10 active learners sharing an 8 CPU, 31 GB host with other services, start with `RUNNER_CONCURRENCY=4` and `NUXT_RUNNER_CONCURRENCY=4`. Four default runs allow up to 2.4 CPUs, 1 GiB and 608 cgroup tasks in total, plus the Runner and proxy budgets. A burst above four simultaneous runs receives HTTP 503. Check CPU throttling, OOM events, 503s and web and database latency before raising both caps together.

## Dokploy Compose service

For Runner updates, use **Deploy** to pull the configured branch (`main`). **Redeploy** rebuilds the existing checkout without pulling new code.

1. Create a **Compose service** of type `docker-compose`. Select **GitHub**, `startodel/startodel`, branch `main`, compose path `./apps/runner/compose.yaml`. The [Compose file](../../apps/runner/compose.yaml) resolves both build contexts to `apps/runner`.
2. Leave domains empty, publish no ports and turn off **Isolated Deployment**, **Randomize** and **Autodeploy**. Deploy manually so each image change passes the gate first. In Dokploy v0.31.7, a Compose service without a domain stays off `dokploy-network`.
3. Generate a dedicated secret privately with `openssl rand -hex 32`. In the **Environment** tab set `RUNNER_SECRET` to that value and `DOCKER_SOCKET_GID` to the recorded GID. Optional `RUNNER_CONCURRENCY` defaults to 2 concurrent runs, shared by learn and author requests. `RUNNER_PER_MINUTE` is the cap per subject and defaults to 60. Each User has a learn subject and an author subject, so the Runner counts them apart. Set `RUNNER_PER_MINUTE` to at least `NUXT_RUNNER_AUTHOR_PER_MINUTE` (60). A service left at the previous value of 10 rejects author runs after 10 per minute even when the app allows 60. An image from before this default already reads the variable: set it and recreate the container. A rebuild is unnecessary when the variable is set.
4. Save and select **Deploy**. Compose pulls both sandbox digests and starts `node-image` and `python-image` before the proxy and then the Runner. A registry or digest failure blocks deployment. Do not bypass dependencies or override the pull policy. Wait for the Runner to be healthy, verify its networks and run the [web smoke test](#end-to-end-check-from-the-web-container) before promoting an upgrade. This does not replace the target-host gVisor gate.

```sh
docker network inspect startodel-runner --format '{{.Driver}} {{.Internal}} {{.Attachable}}'
docker ps --format '{{.Names}} {{.Networks}}'
```

Expect `overlay true true`. Only `runner` (0.5 CPU, 256 MiB) joins this overlay from Compose. It shares the internal `engine` bridge with `runner-proxy` (0.5 CPU, 128 MiB). Only the proxy mounts the Docker socket. It filters requests against the sandbox policy. Keep both services unprivileged and budget separately for each sandbox.

### Image retention and recovery

Keep `node-image` and `python-image` running. Each runs `/bin/sleep infinity` on its exact pin with no network, socket, credentials or submitted code. Compose sets `restart: unless-stopped`. Dokploy's Docker Cleanup can remove unreferenced pins with `docker image prune --all`. A stopped container is insufficient because `docker system prune --all` removes stopped containers before pruning images.

If the Runner becomes `unhealthy` after cleanup, check the authenticated `GET /v1/health` response for HTTP 503 with `missingImages` and the Runner logs for `Missing pinned sandbox image`. Select **Deploy** on the Runner Compose service to pull both pins and restore the holders. Confirm both holders are running and repeat the [web smoke test](#end-to-end-check-from-the-web-container). The Runner and proxy never pull at run time.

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
const readiness = await health.json();
assert.equal(health.status, 200, JSON.stringify(readiness));
assert.equal(readiness.ready, true);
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

Expect exit code 0 and `v26.15.0` with the gVisor release. A 401 indicates a secret mismatch. On a 503 with `missingImages`, follow [image recovery](#image-retention-and-recovery). The `failedInspections` field lists pins Docker could not inspect. For inspection or other health failures, check the Engine, proxy logs, socket GID and runtime. Compose probes this private endpoint every 30 seconds.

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
