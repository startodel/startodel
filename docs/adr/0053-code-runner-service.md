# 53. Code runner service

## Status

Accepted. The Runner service has landed. The gVisor acceptance gate is pending [#339](https://github.com/startodel/startodel/issues/339).

## Context

A Lesson on callback order needs a real Node.js event loop. An Exercise needs to check an answer without disclosing hidden tests. Both authored files and learner edits are untrusted. Today an agent can report test execution without Startodel observing a run. [ADR 0031](0031-exercise-attempts-and-review-enrollment.md)

## Decision

The **Runner** is a thin service in `apps/runner`. It starts a disposable container per run. Deploy the Runner and its filtering proxy sidecar together as an internal [Compose service](../../apps/runner/compose.yaml) on Startodel's Dokploy host, with no domain or published ports. Only the Startodel app server calls the Runner. The browser calls the app. Require a signed-in Session for runs in the first version. For learner runs and author validation requested through MCP, the app binds run permission to a Session of the Tool's authenticated User. Learner Run, Check and `submit_exercise_attempt` use purpose `learn`. Owner verification (`validate_exercise`, Expected Output dry runs and `check_track` output checks) uses purpose `author`. Each purpose has its own per-minute budget. They share one process-wide concurrency cap.

A Block names a runtime ID only. The [core runtime table](../../packages/core/src/runner.ts) selects the exact version, pinned multi-platform image and commands. The [standalone copy](../../apps/runner/src/contract.ts) imports types only. A drift test compares both tables, the host image list and the limits. The Runner and proxy image still use the Node base and ship both supervisors as source. Only the sandbox needs the selected interpreter.

| ID            | Version         | Official image                                                                                        | `run`                   | `test`      |
| ------------- | --------------- | ----------------------------------------------------------------------------------------------------- | ----------------------- | ----------- |
| `node-26`     | Node.js 26.15.0 | `node:26.15.0-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f`  | Node entry file         | `node:test` |
| `python-3.15` | CPython 3.15.3  | `python:3.15.3-slim-bookworm@sha256:703fe652e2a2e47adbeaad9e7513221004a80f013c7c2e01a5ddccf2854c43cc` | Python `.py` entry file | `unittest`  |

Both runtimes use `RUN_LIMITS` per sandbox. Allow 5 s wall time, 3 s CPU, 256 MiB memory without swap, 64 tasks before the [gVisor adjustment](../ops/runner-host.md#gvisor-resource-accounting), 64 KiB each for stdin, stdout and stderr, 1 MiB per file and a 16 MiB tmpfs. With the default times the CPU quota is 0.6 CPU. Keep the same limits for Python. Share interpreter startup across test files so an additional file costs one fork and the learner subprocesses it invokes.

The proxy reconstructs the full create body from the validated request, including the image, executable, fixed supervisor source, encoded arguments and every sandbox setting. Only an exact match is permitted. Readiness requires both images. Each run inspects its own image. Authors cannot choose images, executable paths, flags or host commands.

### Internal HTTP API

Bind HTTP only to the internal network. Authenticate all requests with a shared secret in the `Authorization` header. For each run the app supplies an opaque rate-limit key in `X-Runner-Subject`. Purpose `learn` is an HMAC of the User id. Purpose `author` is an HMAC of `author:` followed by the User id, using the shared secret as the key. The Runner counts each subject on its own. Keep both headers outside the sandbox.

- `POST /v1/runs` takes JSON with `runtime`, `version`, `files`, `stdin` (text), optional `command` (`run` by default or `test`) and optional `limits`. Each file has a unique relative `path` within the work directory, `content`, optional `encoding` (`utf8` by default or `base64`) and optional `role`. Write all files before starting the command. For a multi-file `run`, exactly one file has role `entry`. For `test`, role `test` selects harness inputs. Role `hidden` is also a harness input. Its program stdout and stderr are drained and discarded, bounded by the run's wall time, and omitted from the result, so they cannot truncate the visible report. Reject unknown runtime and version pairs. Clamp `wallMs`, `cpuMs`, `memoryBytes`, `pids`, `stdoutBytes`, `stderrBytes` and `fileBytes` to server maxima.
- Return `stdout`, `stderr`, `stdoutTruncated`, `stderrTruncated`, nullable `exitCode` and `signal`, `time` with `wall` and `cpu` in milliseconds, `memory` (peak bytes) and `status`. Normal termination gives `ok` even for a nonzero exit code. Time, memory and output limits give `timeout`, `memory_limit` and `output_limit` respectively. Other failures give `error`.
- On a per-subject limit, return HTTP 429 with `Retry-After` set to the seconds left in the subject’s fixed one-minute window, rounded up. The app uses its own window for local rejections and as a fallback for older Runners without the header. For a busy slot at either layer (503), the app suggests two seconds because the slot release time is unknown. Session Run and Check return the delay in both `Retry-After` and `data.retryAfterSeconds`.
- `GET /v1/health` reports readiness. `GET /v1/runtimes` lists available runtime IDs, versions and command variants for operations.

Node.js uses the [programmatic `node:test` runner](https://nodejs.org/api/test.html#testrunoptions). The app injects stored `hiddenTest` files as `hidden` inputs at run time. Isolate the hidden files and reporter from learner code. The Runner returns raw output. In test mode `stdout` carries the harness report with program output captured separately inside it. The app server maps it to the [Check results in ADR 0055](0055-optional-exercise-practice.md#checking-an-answer) and withholds hidden files, output and diagnostics from learner responses over HTTP and MCP. Reserve hidden Check diagnostics for [author validation](0055-optional-exercise-practice.md#author-validation). Only the app can set `assessmentMethod: "test_execution"` from a complete Runner report for that Exercise Attempt. Never accept program output, client claims or author dry runs as proof.

### Test report channel

The Node supervisor starts one disposable Node child per test file, in submission order, with a fresh copy of the program. All files share the sandbox deadline, cgroup and output budget. The app orders visible tests before Hidden Tests. The supervisor sends the virtual test source and a fresh random nonce through descriptor 3. The child consumes this input before loading the submission. A one-use module hook resolves the test at its authored path.

Inside this child, `run({ files: [filename], isolation: "none" })` delivers events directly to the reporter. This avoids Node’s child protocol that multiplexes serialized events with program stdout. The reporter binds its writer before import, keeps the nonce in its closure and sends tagged records on descriptor 4. The supervisor verifies the tag, adds the file path itself and encodes program stdout and stderr separately as output events. The app accepts exactly one result per Check in the correct visibility group, with matching file summaries and process exit. It discards hidden diagnostics and output before storage. The existing supervisor tag protects the outer log stream independently.

Tests importing a submission still share its JavaScript environment. Server verification records the observed run. It cannot certify test quality or prevent arbitrary interference with APIs in that environment. Keep confidential comparisons outside the submitted module by invoking the learner program in a child process.

The [Python supervisor](../../apps/runner/src/sandbox.py) re-executes itself with a clean command line before loading its libraries. It receives the payload through a pipe and reaps the short-lived writer before running any submission. Only program files go into a fresh tmpfs directory. For `run` it starts the selected script with stdin.

For `test`, one isolated Python interpreter imports `unittest` and `subprocess` once. It forks and reaps one worker at a time from this clean state. Each worker closes the other files’ descriptors before receiving its own virtual test source, workspace path and random nonce through a private Unix socket pair. The report socket closes on exec. The supervisor authenticates events and supplies the file path. Each file has distinct stdin, stdout and stderr pipes. The supervisor drains and discards hidden streams and omits hidden failure details. Separate workers prevent one suite’s changes to Python modules from affecting later suites. All files share one deadline, cgroup and output budget. Both supervisors sample usage every 50 ms. In their final record, they report a positive cgroup v2 `oom_kill` count from `memory.events` (or `memory.events.local` if needed). This identifies a child OOM kill even before Docker reports it. The Runner still uses Docker’s OOM flag if the supervisor itself is killed; a `SIGKILL` without OOM evidence is not a memory limit.

Python code in the reporter interpreter could inspect the reporter’s frames and credentials. Keep the workspace off its import path with `-I`. Author tests with `unittest.TestCase` and invoke the learner’s program or function through a separate subprocess. Keep assertions in the reporter. Use the complete method name including `test_` as the Check id. Match visibility by file role. Skips, extra tests, missing results, mismatched summaries and inconsistent exits cannot earn a pass. As with Node, an author controls the tests and their quality. The sandbox boundary protects the host.

### Shared host risks

- **Docker access.** The Runner executes no submitted code itself and never receives the Docker socket. It reaches Docker Engine only through a socket proxy. Permit image inspection and one label-filtered container listing for startup cleanup. Restrict create, start, wait, logs and remove to the Runner's own containers. Recheck ownership before every removal. The proxy enforces the image allowlist and sandbox settings on create. Reject host mounts and privileged options.
- **Network access.** [Dokploy](https://docs.dokploy.com/docs/core/networks) joins services to `dokploy-network` by default, making them reachable by name. Use an attachable internal overlay network for the Swarm app and the Compose Runner. Detach the Runner and all sandboxes from `dokploy-network`. Start sandboxes with Docker network `none`. [gVisor networking](https://gvisor.dev/docs/user_guide/networking/) also supports `--network=none` in `runtimeArgs`.
- **Resource exhaustion.** Enforce the run limits above. Both the app and Runner enforce a global concurrency cap and a per-subject rate limit. The app defaults to 10 learn runs per minute (`NUXT_RUNNER_PER_MINUTE`) and 60 author runs per minute (`NUXT_RUNNER_AUTHOR_PER_MINUTE`). The Runner admits `RUNNER_PER_MINUTE` runs per subject per minute and defaults to 60, matching the author budget. A container still running at the previous default of 10 rejects author runs after 10 per minute. Set the variable to at least the author budget and recreate the container. An image from before this default already reads the variable, so a rebuild is unnecessary when it is set. Concurrency defaults to 2 and stays shared, so author verification can occupy both slots and delay a learner run. Reserve capacity for the app and database by limiting the Runner service's CPU and memory.
- **gVisor compatibility.** On Linux 5.9 or newer, [install](https://gvisor.dev/docs/user_guide/install/) and register [gVisor](https://gvisor.dev/docs/) with `runsc install` and reload Docker. Require `runsc`, a non-root user, a read-only root filesystem, a small tmpfs work directory and no capabilities or privileged mode.
- **Image supply chain.** Compose pulls both pinned digests before rollout and keeps one networkless container per pin running `/bin/sleep infinity`. These containers never receive submitted code. Running containers protect the images from both image and system prune. A stopped container would be removed by system prune. A missing image fails readiness and the affected run. Never pull at run time. See [image retention and recovery](../ops/runner-host.md#image-retention-and-recovery).
- **Hidden tests.** The bootstrap receives files in the container command arguments and clears those arguments before starting learner code. Process data may still be visible through procfs. The confidentiality test checks for a fresh hidden marker under both runtimes. Only the runsc result on the target host satisfies the gate.

### Runtime acceptance

Keep a gVisor compatibility suite for each runtime in the tests for `apps/runner`. Enable either runtime or an image upgrade only after its suite passes on the pinned image under the sandbox restrictions above.

The Node.js suite must cover `worker_threads` loading a second file, `fs`, `http` on loopback, `child_process`, timers and event loop ordering across `process.nextTick`, promises, `setTimeout` and `setImmediate`. When an I/O callback schedules both, [expect `setImmediate` before a zero-delay timer](https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick). Allow either order at top level.

On de2, the original two-file Python Check timed out under runsc at `561a34cc`. The bootstrap imported its dependencies on both sides of exec and started another interpreter with a full unittest import for every file. In a local replay with the pinned amd64 CPython 3.15.3 files, median wall time over five trials fell from 3.25 s to 1.86 s for the two-file privacy fixture and from 3.67 s to 1.63 s for three simple files. The replay approximated the CPU quota by pausing the process group for 40 ms per 100 ms. Only the host gate measures runsc overhead.

The Python suite checks version, isolation, stdin, imports, file selection, hidden markers, the result channel, successful and failing Checks, and output, memory, process and time limits. Require a three-file Check with one learner subprocess per file to complete in under 3.5 s at the default 0.6 CPU quota, leaving 1.5 s of wall time. Run the [host smoke test and acceptance gate](../ops/runner-host.md#verification) for both images. CI uses runc for trusted fixtures only.

### Rejected alternatives

- [Judge0 CE](https://github.com/judge0/judge0) (GPL-3.0) uses [privileged containers](https://github.com/judge0/judge0/blob/v1.13.1/docker-compose.yml). Its latest release is [v1.13.1 of 2024-04-18](https://github.com/judge0/judge0/releases/tag/v1.13.1). Its [catalog](https://ce.judge0.com/languages) stops at Node.js 22.08.0 and offers only SQLite 3.27.2 for SQL.
- [Piston](https://github.com/engineer-man/piston) uses a privileged container and builds packages per language and version, up to [Node.js 20.11.1](https://github.com/engineer-man/piston/tree/master/packages/node). Its [last code changes](https://github.com/engineer-man/piston/commits/master/) were in early 2025. Its public API closed to commercial use on 2026-02-15.
- WebContainers require a [commercial license](https://webcontainers.io/enterprise) for commercial production use and [COOP and COEP headers](https://webcontainers.io/guides/configuring-headers) across the site.
- [QuickJS](https://bellard.org/quickjs/quickjs.html) and [Web Workers](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers) lack Node.js fidelity for `process.nextTick`, `setImmediate`, `fs`, `http` and [event loop order](https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick). Browser tests cannot stay hidden.
- [`node:vm`](https://nodejs.org/api/vm.html) is “not a security mechanism”. The [Node.js permission model](https://nodejs.org/api/permissions.html) is a “seat belt” for trusted code and offers no protection against malicious code.

## Consequences

[Runnable Code Blocks](0054-runnable-and-annotated-code-blocks.md) and Exercises share one execution contract. Scale first by adding Runner workers behind a queue on this host, then move the Runner to a second host. Kata or Firecracker can replace gVisor behind the same API.

The [host setup issue #339](https://github.com/startodel/startodel/issues/339) tracks committing the runbook `docs/ops/runner-host.md`, the idempotent setup script `ops/runner/setup-host.sh` and a smoke-test command such as `bash ops/runner/smoke-test.sh` so operators can restore the entire Startodel stack, including the Runners, on a fresh VPS using the repository alone.

Use author validation findings in `check_track` only for the same original Block Hash and runtime version. Keep execution outside the [publishing transaction](0025-track-content-checks.md).

When a feature changes what authors write, update Track authoring in `docs/agent-guide` and the `check_track` warnings in the same PR. Regenerate the guide and skills copies with `pnpm guide:build && pnpm skills:build`. This is required for every PR changing Block or Exercise fields, MCP Tools or learner-visible behavior.

## Open questions

- Should guests be able to run examples in Public Tracks?
- Should SQL tasks start with embedded SQLite or a PostgreSQL container per run?
