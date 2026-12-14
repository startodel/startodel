#!/usr/bin/env bash
set -euo pipefail

read -r _ image < "$(dirname "$0")/../../apps/runner/Dockerfile"
[[ $image =~ ^node:[^@[:space:]]+@sha256:[a-f0-9]{64}$ ]] || {
  echo "Expected a digest-pinned Node image in the Runner Dockerfile" >&2
  exit 1
}

docker run --rm --pull=never --runtime=runsc --network=none --read-only \
  --user=1000:1000 --cap-drop=ALL --security-opt=no-new-privileges \
  -i "$image" node --input-type=commonjs - <<'NODE'
const os = require("node:os");
const net = require("node:net");

function fail(message) {
  console.error("Runner smoke test failed: " + message);
  process.exit(1);
}

const release = os.release();
console.log(process.version, release);
if (process.version !== "v26.15.0") fail("expected Node v26.15.0");
if (!release.endsWith("-gvisor")) fail("expected a -gvisor kernel release");
for (const [name, addresses] of Object.entries(os.networkInterfaces())) {
  if (addresses.some(address => !address.internal)) fail("external interface " + name);
}

const socket = net.connect(80, "192.0.2.1");
socket.setTimeout(3000, () => fail("outbound connection timed out instead of failing"));
socket.once("connect", () => fail("outbound connection succeeded"));
socket.once("error", error => {
  if (error.code !== "ENETUNREACH") fail("unexpected connection error: " + error.message);
  console.log("No external interface or route (ENETUNREACH)");
});
NODE
