"""Serve the built site on an ephemeral loopback port with isolated settings."""

import os
import shutil
import socket
import subprocess
import tempfile
import threading
import time
from datetime import UTC, datetime
from pathlib import Path

import uvicorn
from fastapi import HTTPException

from azelia.api import AzeliaRuntime, create_app
from azelia.framing import StreamFramer
from azelia.sources import SimulatorSource

if not Path("frontend/dist/index.html").exists():
    raise RuntimeError("Build the frontend first")

os.environ["AZELIA_OFFLINE"] = "1"
os.environ.setdefault("AZELIA_SIM_TTFF_S", "2")
tmp_dir = Path(tempfile.mkdtemp(prefix="azelia_visual_"))
cache_dir = tmp_dir / "cache"
cache_dir.mkdir(parents=True, exist_ok=True)
for name in ("gps", "iss", "leo", "starlink"):
    shutil.copy(Path("tests/fixtures") / f"celestrak_{name}.json", cache_dir / f"{name}.json")

runtime = AzeliaRuntime(SimulatorSource(), tmp_dir / "recordings", cache_dir=cache_dir)
runtime.start()
app = create_app(runtime)


# A test-only route injects the stored synthetic GSV/GSA bytes when offline.
# No orbital predictions or fabricated hardware observations are supplied.
@app.post("/fixture")
def fixture():
    if runtime.geometry().get("gps"):
        raise HTTPException(409)
    raw = Path("tests/fixtures/synthetic_multipart_gsv_3dfix.nmea").read_bytes()
    for line in StreamFramer().feed(raw + b"\n"):
        assert line.checksum_ok
        if line.sentence_type in ("GPGSV", "GPGSA"):
            runtime._on_line(line, datetime.now(UTC), time.monotonic())
    return {"fixture": True}


# Register before the SPA catch-all.
app.router.routes.insert(0, app.router.routes.pop())
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    server = uvicorn.Server(uvicorn.Config(app, log_level="warning"))
    thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
    thread.start()
    try:
        for _ in range(100):
            if server.started:
                break
            time.sleep(0.05)
        subprocess.run(
            ["node", "frontend/smoke.cjs"],
            env={**os.environ, "SMOKE_PORT": str(sock.getsockname()[1])},
            check=True,
        )
    finally:
        server.should_exit = True
        thread.join(5)
        runtime.stop()
