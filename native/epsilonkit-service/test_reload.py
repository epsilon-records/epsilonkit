"""Exercise the actual worker behind the external supervisor without a model."""
import os
from pathlib import Path
import shutil
import sys
import tempfile
import threading
import time
import json
import subprocess
import reload

with tempfile.TemporaryDirectory() as work:
    root = Path(work)
    (root / ".git").mkdir()
    state = root/"state"
    agent = root/"fixture"
    agent.write_text("""#!/bin/sh
set -eu
while [ "$1" != --output-last-message ]; do shift; done
cat >/dev/null
while ! test -f resume; do sleep .05; done
echo '{"kind":"question","message":"Approve?","choices":["Yes"]}' > "$2"
""")
    agent.chmod(0o700)
    os.environ.update(EPSILONKIT_PROJECT=work, EPSILONKIT_STATE=str(state), EPSILONKIT_CODEX=str(agent))
    prev = root/"previous"
    candidate = Path(sys.argv[1]).resolve()
    shutil.copy(candidate,prev)
    proc = reload.start(prev,state)
    try:
        def call(*args):
            return json.loads(subprocess.check_output([candidate,*args]))["result"]
        call("agent","launch","--agent","codex","--prompt=hello")
        for _ in range(100):
            if call("snapshot")["phase"]=="working":
                break
            time.sleep(.05)
        assert call("snapshot")["phase"]=="working"
        def release():
            time.sleep(.5)
            if proc.poll() is None and (state / "drain").exists():
                (root/"deferred").touch()
            (root/"resume").touch()
        threading.Thread(target=release).start()
        old = proc.pid
        proc = reload.replace(proc,prev,candidate,state)
        assert proc.pid != old and (root/"deferred").exists()
        before = call("snapshot")
        assert before["phase"]=="waiting"
        bad = root/"bad"
        bad.write_text("""#!/bin/sh
if [ "$1" = health ]; then echo '{"result":{"version":1}}'; else exit 1; fi
""")
        bad.chmod(0o700)
        proc = reload.replace(proc,prev,bad,state)
        assert proc.poll() is None and call("snapshot")==before
        print("PASS deferred restart, successful reload, failed startup rollback, pending state")
    finally:
        reload.stop(proc,state)
