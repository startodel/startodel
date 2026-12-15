"""PID 1 in the Python sandbox. Only children execute submitted code."""

import base64
import codecs
import json
import os
from pathlib import Path
import resource
import selectors
import signal
import socket
import subprocess
import sys
import tempfile
import time


def request():
    # Re-exec with a clean command line. A short-lived writer feeds the original
    # arguments through a pipe, even for requests larger than the pipe buffer.
    if len(sys.argv) > 1:
        reader, writer = os.pipe()
        if os.fork() == 0:
            os.close(reader)
            with os.fdopen(writer, "wb") as stream:
                stream.write(base64.b64decode("".join(sys.argv[1:])))
            os._exit(0)
        os.close(writer)
        os.dup2(reader, 0)
        os.close(reader)
        os.execv(sys.executable, sys.orig_argv[:5])  # python3 -I -B -c <bootstrap>
    data = json.load(sys.stdin)
    sys.stdin.close()
    os.wait()
    return data


def content(file):
    if file.get("encoding") == "base64":
        return base64.b64decode(file["content"])
    return file["content"].encode()


def workspace():
    cwd = Path(tempfile.mkdtemp(dir=".", prefix="work-"))
    for file in run["files"]:
        if file.get("role") in ("test", "hidden"):
            continue
        path = cwd / file["path"]
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("xb") as stream:
            stream.write(content(file))
    return cwd


def counter(*paths):
    if os.getpid() != 1:
        return None
    for name in paths:
        try:
            value = (Path("/sys/fs/cgroup") / name).read_text()
            if name == "cpu.stat":
                return int(dict(line.split() for line in value.splitlines())["usage_usec"])
            return int(value)
        except (OSError, KeyError, ValueError):
            continue


def usage():
    global peak
    own = resource.getrusage(resource.RUSAGE_SELF)
    children = resource.getrusage(resource.RUSAGE_CHILDREN)
    usec = counter("cpu.stat")
    if usec is None:
        nanos = counter("cpuacct/cpuacct.usage")
        usec = nanos / 1000 if nanos is not None else (
            own.ru_utime + own.ru_stime + children.ru_utime + children.ru_stime
        ) * 1e6
    memory = counter("memory.peak", "memory/memory.max_usage_in_bytes",
                     "memory.current", "memory/memory.usage_in_bytes")
    peak = max(peak, memory or max(own.ru_maxrss, children.ru_maxrss) * 1024)
    return {"cpu": usec / 1000, "memory": peak}


def emit(**record):
    print(json.dumps({"tag": tag, **record}), flush=True)


def send(key, chunk):
    data = chunk[:remaining[key]]
    remaining[key] -= len(data)
    for start in range(0, len(data), 8192):
        emit(**{key: base64.b64encode(data[start:start + 8192]).decode()})
    if not remaining[key]:
        # Include the overflow byte so the Runner can distinguish truncation.
        child.kill()
        sys.exit(0)


# The reporter runs in isolated mode (-I). The working tree stays off its
# import path. Tests invoke learner code via subprocess, never in the
# interpreter holding the capability. The socket does not survive exec.
SUITE = r"""
import json, socket, sys, types, unittest

channel = socket.socket(fileno=int(sys.argv.pop()))
channel.set_inheritable(False)
with channel.makefile("rb") as source:
    spec = json.load(source)
nonce = spec["nonce"]

def report(kind, **data):
    record = json.dumps([kind, data], ensure_ascii=False, separators=(",", ":"))
    channel.sendall((nonce + record + "\n").encode())

class Result(unittest.TestResult):
    passed = failed = 0

    def addSuccess(self, test):
        self.passed += 1
        report("pass", name=test._testMethodName)

    def failure(self, test, err, assertion):
        self.failed += 1
        message = "" if spec["hidden"] else str(err[1])
        report("fail", name=test._testMethodName, assertion=assertion, message=message)

    def addFailure(self, test, err):
        self.failure(test, err, True)

    def addError(self, test, err):
        self.failure(test, err, False)

module = types.ModuleType("exercise_tests")
module.__file__ = spec["path"]
sys.modules[module.__name__] = module
exec(compile(spec["source"], module.__file__, "exec"), vars(module))
result = unittest.defaultTestLoader.loadTestsFromModule(module).run(Result())
# Skips, subtest errors and unexpected successes cannot establish a complete report.
if not result.wasSuccessful() or result.testsRun != result.passed + result.failed:
    sys.exit(1)
report("summary", tests=result.testsRun, passed=result.passed, failed=result.failed,
       success=result.failed == 0)
sys.exit(int(bool(result.failed)))
"""


def launch(test):
    global child
    if test:
        channel, reporter = socket.socketpair()
        args = ["-I", "-B", "-u", "-c", SUITE, str(reporter.fileno())]
    else:
        entry = next((f for f in run["files"] if f.get("role") == "entry"), run["files"][0])
        args = ["-B", "-u", "--", "./" + entry["path"]]
    child = subprocess.Popen(
        [sys.executable, *args], cwd=workspace(),
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        pass_fds=(reporter.fileno(),) if test else (),
    )
    hidden = test and test["role"] == "hidden"
    if test:
        reporter.close()
        nonce = os.urandom(16).hex()
        channel.sendall(json.dumps({
            "nonce": nonce, "source": content(test).decode(),
            "path": test["path"], "hidden": hidden,
        }).encode())
        channel.shutdown(socket.SHUT_WR)

    def event(kind, data):
        record = {"file": test["path"], "type": "test:" + kind, "data": data}
        send("stdout", (json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n").encode())

    reports = b""
    decoders = {key: codecs.getincrementaldecoder("utf-8")("replace") for key in remaining}

    def receive(key, chunk):
        nonlocal reports
        if key == "report":
            reports += chunk
            while b"\n" in reports:
                line, reports = reports.split(b"\n", 1)
                if not line.startswith(nonce.encode()):
                    sys.exit(1)
                kind, data = json.loads(line[len(nonce):])
                event(kind, data)
            if not chunk and reports:
                sys.exit(1)
            if len(reports) > limits["stdoutBytes"] + len(nonce):
                send("stdout", bytes(remaining["stdout"]))
        elif not test:
            send(key, chunk)
        elif not hidden:
            message = decoders[key].decode(chunk, final=not chunk)
            if message:
                event(key, {"message": message})

    with selectors.DefaultSelector() as streams:
        streams.register(child.stdout, selectors.EVENT_READ, "stdout")
        streams.register(child.stderr, selectors.EVENT_READ, "stderr")
        if test:
            streams.register(channel, selectors.EVENT_READ, "report")
        pending = run["stdin"].encode()
        streams.register(child.stdin, selectors.EVENT_WRITE, "stdin")
        sample = time.monotonic() + 0.05
        while streams.get_map() or child.poll() is None:
            for stream, _ in streams.select(max(0, sample - time.monotonic())):
                key = stream.data
                if key == "stdin":
                    try:
                        pending = pending[os.write(stream.fd, pending[:4096]):]
                    except BrokenPipeError:
                        pending = b""
                    if pending:
                        continue
                else:
                    chunk = os.read(stream.fd, 8192)
                    receive(key, chunk)
                    if chunk:
                        continue
                streams.unregister(stream.fileobj)
                stream.fileobj.close()
            if time.monotonic() >= sample:
                emit(**usage())
                sample = time.monotonic() + 0.05
    return child.wait()


def expired(*_):
    if child is not None:
        child.kill()
    os._exit(137)


run = request()
child = None
limits = run["limits"]
signal.signal(signal.SIGALRM, expired)
signal.setitimer(signal.ITIMER_REAL, limits["wallMs"] / 1000 + 2)
tag = os.urandom(16).hex()
remaining = {key: limits[key + "Bytes"] + 1 for key in ("stdout", "stderr")}
peak = 0
emit(**usage())
tests = [f for f in run["files"] if f.get("role") in ("test", "hidden")]
failed = False
for test in tests or [None]:
    code = launch(test)
    if code not in (0, 1):
        break
    failed |= code == 1
if failed and code == 0:
    code = 1
emit(**usage(), exitCode=code if code >= 0 else None,
     signal=signal.Signals(-code).name if code < 0 else None)
