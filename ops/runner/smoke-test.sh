#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "$0")/images.sh"

sandbox=(docker run --rm --pull=never --runtime=runsc --network=none --read-only
  --user=1000:1000 --cap-drop=ALL --security-opt=no-new-privileges
  --memory=256m --memory-swap=256m --cpus=0.6 --pids-limit=152
  --tmpfs /tmp:rw,nosuid,nodev,noexec,size=16m,mode=1777 -w /tmp)
"${sandbox[@]}" -i "$node_image" node --input-type=commonjs - <<'NODE'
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

bootstrap=$(<"$(dirname "$0")/../../apps/runner/src/sandbox.py")
"${sandbox[@]}" -i "$python_image" python3 -I -B - "$bootstrap" <<'PY'
import base64, errno, json, os, platform, socket, subprocess, sys

print(platform.python_version(), os.uname().release)
assert platform.python_version() == "3.15.3"
assert os.uname().release.endswith("-gvisor")
assert all(name == "lo" for _, name in socket.if_nameindex())
with socket.socket() as sock:
    sock.settimeout(3)
    assert sock.connect_ex(("192.0.2.1", 80)) == errno.ENETUNREACH
print("No external interface or route (ENETUNREACH)")

def check(command, files, expected_exit):
    request = dict(runtime="python-3.15", version="3.15.3", command=command,
                   stdin="41\n", files=files,
                   limits=dict(stdoutBytes=65536, stderrBytes=65536, wallMs=5000))
    data = base64.b64encode(json.dumps(request).encode()).decode()
    logs = subprocess.check_output([sys.executable, "-I", "-B", "-c", sys.argv[1], data], timeout=5)
    records = [json.loads(line) for line in logs.splitlines()]
    assert all(r["tag"] == records[0]["tag"] for r in records)
    assert records[-1]["exitCode"] == expected_exit and records[-1]["signal"] is None
    return b"".join(base64.b64decode(r["stdout"]) for r in records if "stdout" in r)

main = dict(path="main.py", content="print(int(input()) + 1)")
assert check("run", [main], 0) == b"42\n"
suite = dict(path="test_increment.py", role="test", content="""
import subprocess, sys, unittest
class Increment(unittest.TestCase):
    def test_add(self):
        value = subprocess.check_output([sys.executable, "main.py"], input="1", text=True)
        self.assertEqual(value.strip(), "2")
    def test_fail(self):
        self.fail("expected failure")
""")
events = [json.loads(line) for line in check("test", [main, suite], 1).splitlines()]
assert [(e["type"], e["data"].get("name")) for e in events] == [
    ("test:pass", "test_add"), ("test:fail", "test_fail"), ("test:summary", None)
]
assert events[-1]["data"] == dict(tests=2, passed=1, failed=1, success=False)
print("Python bootstrap run and unittest pass/fail verified")
PY
