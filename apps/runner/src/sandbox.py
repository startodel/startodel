"""PID 1 in the Python sandbox. Only children execute submitted code."""

import binascii
import os
import sys

# Drop the request from argv before any submission runs. Only load the full
# supervisor after exec. The writer can stream requests larger than a pipe.
if len(sys.argv) > 1:
    reader, writer = os.pipe()
    if os.fork() == 0:
        os.close(reader)
        with os.fdopen(writer, "wb") as stream:
            stream.write(binascii.a2b_base64("".join(sys.argv[1:])))
        os._exit(0)
    os.close(writer)
    os.dup2(reader, 0)
    os.close(reader)
    os.execv(sys.executable, sys.orig_argv[:5])  # python3 -I -B -c <bootstrap>

import codecs
import json
import resource
import selectors
import signal
import socket
import subprocess
import time


def request():
    data = json.load(sys.stdin)
    sys.stdin.close()
    os.wait()
    return data


def content(file):
    if file.get("encoding") == "base64":
        return binascii.a2b_base64(file["content"])
    return file["content"].encode()


def workspace():
    cwd = "work-" + os.urandom(16).hex()
    os.mkdir(cwd, 0o700)
    for file in run["files"]:
        if file.get("role") in ("test", "hidden"):
            continue
        path = os.path.join(cwd, file["path"])
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "xb") as stream:
            stream.write(content(file))
    return cwd


def counter(*paths, key=None):
    if os.getpid() != 1:
        return None
    for name in paths:
        try:
            with open("/sys/fs/cgroup/" + name) as counter_file:
                value = counter_file.read()
            if key is not None:
                return int(dict(line.split() for line in value.splitlines())[key])
            return int(value)
        except (OSError, KeyError, ValueError):
            continue


def usage():
    global peak
    usec = counter("cpu.stat", key="usage_usec")
    memory = counter("memory.peak", "memory/memory.max_usage_in_bytes",
                     "memory.current", "memory/memory.usage_in_bytes")
    if usec is None or memory is None:
        own = resource.getrusage(resource.RUSAGE_SELF)
        children = resource.getrusage(resource.RUSAGE_CHILDREN)
    if usec is None:
        nanos = counter("cpuacct/cpuacct.usage")
        usec = nanos / 1000 if nanos is not None else (
            own.ru_utime + own.ru_stime + children.ru_utime + children.ru_stime
        ) * 1e6
    if memory is None:
        memory = max(own.ru_maxrss, children.ru_maxrss) * 1024
    peak = max(peak, memory)
    return {"cpu": usec / 1000, "memory": peak}


def emit(**record):
    print(json.dumps({"tag": tag, **record}), flush=True)


def send(key, chunk):
    data = chunk[:remaining[key]]
    remaining[key] -= len(data)
    for start in range(0, len(data), 8192):
        emit(**{key: binascii.b2a_base64(data[start:start + 8192], newline=False).decode()})
    if not remaining[key]:
        # Include the overflow byte so the Runner can distinguish truncation.
        child.kill()
        sys.exit(0)


# The reporter runs in isolated mode (-I). The working tree stays off its
# import path. Tests invoke learner code via subprocess, never in the
# interpreter holding the capability. The socket does not survive exec.
SUITE = r"""
import json, os, socket, subprocess, sys, types, unittest

# Fork from a pristine interpreter with unittest and subprocess already
# loaded. Only the worker gets its suite's source, nonce and standard streams.
fds = list(map(int, sys.argv[1:]))
failed = False
while fds:
    stdin, stdout, stderr, report_fd = fds[:4]
    pid = os.fork()
    if pid == 0:
        for target, fd in enumerate((stdin, stdout, stderr)):
            os.dup2(fd, target)
        for fd in fds:
            if fd != report_fd:
                os.close(fd)
        break
    for fd in fds[:4]:
        os.close(fd)
    del fds[:4]
    code = os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1])
    if code < 0:
        os.kill(os.getpid(), -code)
    if code not in (0, 1):
        sys.exit(code)
    failed |= code == 1
else:
    sys.exit(int(failed))

channel = socket.socket(fileno=report_fd)
channel.set_inheritable(False)
with channel.makefile("rb") as source:
    spec = json.load(source)
os.chdir(spec["cwd"])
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


def start_reporter(tests):
    # Give each file separate pipes, including for output from grandchildren.
    # No output delimiter can be spoofed, and a hidden stream stays hidden.
    streams = []
    fds = []
    for _ in tests:
        stdin, write = os.pipe()
        read, stdout = os.pipe()
        errors, stderr = os.pipe()
        channel, reporter = socket.socketpair()
        streams.append((
            os.fdopen(write, "wb"), os.fdopen(read, "rb"), os.fdopen(errors, "rb"), channel,
        ))
        fds.extend((stdin, stdout, stderr, reporter.detach()))
    try:
        process = subprocess.Popen(
            [sys.executable, "-I", "-B", "-u", "-c", SUITE, *map(str, fds)],
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            pass_fds=fds,
        )
    finally:
        for fd in fds:
            os.close(fd)
    return process, streams


def capture(stdin, stdout, stderr, channel=None, test=None):
    if test:
        nonce = os.urandom(16).hex()
        channel.sendall(json.dumps({
            "nonce": nonce, "source": content(test).decode(), "cwd": workspace(),
            "path": test["path"], "hidden": test["role"] == "hidden",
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
        elif test["role"] != "hidden":
            message = decoders[key].decode(chunk, final=not chunk)
            if message:
                event(key, {"message": message})

    with selectors.DefaultSelector() as streams:
        streams.register(stdout, selectors.EVENT_READ, "stdout")
        streams.register(stderr, selectors.EVENT_READ, "stderr")
        if test:
            streams.register(channel, selectors.EVENT_READ, "report")
        pending = run["stdin"].encode()
        streams.register(stdin, selectors.EVENT_WRITE, "stdin")
        sample = time.monotonic() + 0.05
        while streams.get_map():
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


def wait_child():
    # Keep accounting even if the program closes its streams before exiting.
    while True:
        try:
            return child.wait(timeout=0.05)
        except subprocess.TimeoutExpired:
            emit(**usage())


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
if tests:
    child, pipes = start_reporter(tests)
    try:
        for test, streams in zip(tests, pipes):
            capture(*streams, test)
    except ConnectionError:
        # An abnormal worker exit closes the unused sockets while we may
        # already be sending the next file. Preserve that exit or signal.
        if wait_child() in (0, 1):
            raise
else:
    entry = next((f for f in run["files"] if f.get("role") == "entry"), run["files"][0])
    child = subprocess.Popen(
        [sys.executable, "-B", "-u", "--", "./" + entry["path"]], cwd=workspace(),
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    )
    capture(child.stdin, child.stdout, child.stderr)
code = wait_child()
final = usage()
if (counter("memory.events", "memory.events.local", key="oom_kill") or 0) > 0:
    final["oomKilled"] = True
emit(**final, exitCode=code if code >= 0 else None,
     signal=signal.Signals(-code).name if code < 0 else None)
