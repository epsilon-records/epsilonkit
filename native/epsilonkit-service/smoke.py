"""Offline standalone client and restart exercise. Never invokes a real agent."""
import json, os, pathlib, subprocess, sys, tempfile, time
binary = pathlib.Path(sys.argv[1]).resolve()

with tempfile.TemporaryDirectory() as tmp:
    root = pathlib.Path(tmp)
    (root / ".git").mkdir()
    agent = root / "fake"
    agent.write_text("""#!/bin/sh
set -eu
while [ "$1" != --output-last-message ]; do shift; done
cat > transcript
echo turn >> count
if grep -q 'Blue' transcript; then
  echo '{"kind":"done","message":"Recorded","choices":[]}' > "$2"
else
  echo '{"kind":"question","message":"Color?","choices":["Red","Blue"]}' > "$2"
fi
""")
    agent.chmod(0o700)
    env = dict(os.environ, EPSILONKIT_PROJECT=tmp, EPSILONKIT_STATE=str(root / 'state'), EPSILONKIT_CODEX=str(agent))
    def call(*args):
        return json.loads(subprocess.check_output([binary,*args],env=env))["result"]
    def wait(key,value):
        for _ in range(120):
            state = call("snapshot")
            if state[key] == value:
                return state
            time.sleep(.1)
        raise RuntimeError("Timed out " + key)
    def start():
        return subprocess.Popen([binary,"serve"],env=env,stdout=subprocess.DEVNULL)
    proc = start()
    try:
        wait("project",str(root.resolve()))
        sid = call("agent","launch","--agent","codex","--prompt=Choose")["outcome"]["sessionId"]
        q = wait("phase","waiting")
        drain = root / "state/drain"
        drain.touch()
        assert proc.wait(5)==0
        drain.unlink(missing_ok=True)
        proc=start()
        a=call("chat","approvals","--session",sid)["approvals"][0]
        assert a["token"] == q["revision"]
        call("chat","decide","--session",sid,"--review",a["token"],"--option=1")
        assert wait("phase","idle")["entries"][-1]["text"]=="Recorded"
        assert (root / "count").read_text().splitlines()==["turn","turn"]
        assert call("agent","read","--id",sid)["entries"][2]["text"]=="Blue"
        print("PASS standalone restart, choices, transcript and two turns")
    finally:
        if proc.poll() is None:
            proc.terminate()
            proc.wait()
