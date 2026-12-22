"""Opt-in development supervisor. Run only on a trusted local developer checkout."""
import argparse
import fcntl
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import tempfile
import time

def checked(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 2:
        raise ValueError("untrusted file")
    return path.read_bytes()

def sources(root):
    if (root / "src").is_symlink():
        raise ValueError("untrusted source path")
    return {p.relative_to(root): checked(p) for p in (root / "src").glob("*.rs")}

def healthy(binary):
    data = subprocess.check_output([binary, "health"], timeout=5)
    return json.loads(data)["result"]["version"] == 1

def build(snapshot, work):
    for name, data in snapshot.items():
        path = work / name
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(data)
    subprocess.run(["cargo","build","--frozen"], cwd=work, check=True, timeout=600,
                   env=dict(os.environ, CARGO_TARGET_DIR=str(work / "target")))
    binary = work / "target/debug/epsilonkit-service"
    if not healthy(binary):
        raise ValueError("health check failed")
    return binary

def stop(proc, state):
    if proc.poll() is None:
        (state / "drain").touch()
        proc.wait()  # Never kill an in-flight Codex turn.
    (state / "drain").unlink(missing_ok=True)

def start(binary, state):
    proc = subprocess.Popen([binary,"serve"], stdout=subprocess.DEVNULL)
    try:
        for _ in range(100):
            if proc.poll() is not None:
                raise RuntimeError("worker failed")
            ready = state / "ready"
            if ready.exists() and ready.read_text()==str(proc.pid) and healthy(binary):
                return proc
            time.sleep(.1)
        raise RuntimeError("worker not ready")
    except BaseException:
        stop(proc,state)
        raise

def replace(worker, previous, binary, state):
    if not healthy(binary):
        return worker
    stop(worker,state)
    try:
        proc = start(binary,state)
    except (RuntimeError, OSError, subprocess.SubprocessError, ValueError):
        print("Startup failed. Restoring last working service.",flush=True)
        return start(previous,state)
    shutil.copyfile(binary,previous)
    return proc

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--trust-checkout", required=True, type=Path)
    root = parser.parse_args().trust_checkout
    if not root.is_absolute() or root != root.resolve() or root != Path(__file__).resolve().parent:
        parser.error("Pass this service checkout's exact absolute path")
    if not (root.parent.parent / ".git").exists() or root.stat().st_uid != os.getuid():
        parser.error("Local owner-controlled checkout required")
    state = Path(os.environ["EPSILONKIT_STATE"])
    if not state.is_absolute() or state != state.resolve():
        parser.error("Use an absolute private state path")
    state.mkdir(mode=0o700,parents=True,exist_ok=True)
    if state.stat().st_mode & 0o077:
        parser.error("Use private state")
    lease = (state / "supervisor.lock").open("a")
    fcntl.flock(lease,fcntl.LOCK_EX | fcntl.LOCK_NB)
    fixed = {Path(n):checked(root/n) for n in ("Cargo.toml","Cargo.lock","schema.json")}
    with tempfile.TemporaryDirectory() as temp:
        work = Path(temp)
        seen = sources(root)
        previous = work / "known-good"
        shutil.copy(build({**fixed,**seen},work),previous)
        worker = start(previous,state)
        try:
            while True:
                time.sleep(.5)
                if worker.poll() is not None:
                    worker = start(previous,state)
                try:
                    current = sources(root)
                    if current == seen:
                        continue
                    time.sleep(.8)
                    if current != sources(root):
                        continue
                    seen = current
                    shutil.rmtree(work / "src")
                    candidate = build({**fixed,**seen},work)
                    if seen == sources(root):
                        worker = replace(worker,previous,candidate,state)
                except (ValueError,OSError,subprocess.SubprocessError):
                    print("Reload refused. Check local changes.",flush=True)
        finally:
            stop(worker,state)

if __name__ == "__main__":
    main()
