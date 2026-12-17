"""FastAPI + WebSocket backend for Azelia Mission Control."""

from __future__ import annotations

import asyncio
import os
import threading
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
from datetime import datetime
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from azelia import __version__
from azelia.framing import FramedLine, frame_record
from azelia.gnss import GnssStateMachine
from azelia.models import ConnectionState, DataSourceBadge, TelemetrySnapshot
from azelia.orbital import Engine, Observer, Position
from azelia.recorder import SessionRecorder, export_satellites_csv, export_snapshot_json
from azelia.sources import (
    DataSource,
    ReplaySource,
    SerialSource,
    SimulatorSource,
    list_serial_ports,
)


class SourceSwitchRequest(BaseModel):
    """Request body for switching active DataSource."""

    mode: Literal["serial", "replay", "simulator"]
    port: str | None = None
    file_path: str | None = None
    speed: float = 1.0


class Seek(BaseModel):
    fraction: float = Field(ge=0, le=1)


class PrivacyRequest(BaseModel):
    """Request body for toggling privacy mode."""

    enabled: bool


class ReplaySpeedRequest(BaseModel):
    """Request body for changing replay playback speed."""

    speed: float


class AzeliaRuntime:
    """Thread-safe coordinator between DataSource threads, GnssStateMachine, Recorder, and WS."""

    def __init__(
        self,
        initial_source: DataSource | None = None,
        recordings_dir: Path | str = "recordings",
        cache_dir: Path | str | None = None,
    ) -> None:
        self._lock = threading.RLock()
        badge = initial_source.badge if initial_source else DataSourceBadge.LOCAL_HARDWARE
        self.state_machine = GnssStateMachine(source_badge=badge)
        self.recorder = SessionRecorder(recordings_dir=recordings_dir)
        self._source: DataSource | None = initial_source
        self._ws_clients: set[WebSocket] = set()

        self.observer = Observer(self.recorder.recordings_dir)
        if cache_dir is not None:
            resolved_cache = Path(cache_dir)
        elif Path(recordings_dir) == Path("recordings"):
            resolved_cache = Path(os.environ.get("AZELIA_CACHE_DIR", "cache"))
        else:
            resolved_cache = self.recorder.recordings_dir / "cache"
        self.engine = Engine(resolved_cache)
        self._transition = threading.Lock()
        self.mask: dict[str, list[int]] = {}
        self.connections = 0
        self.last_gsv = 0.0
        self.history: list[dict[str, Any]] = []

    def active(self) -> tuple[str, Position | None]:
        sm = self.state_machine
        return self.observer.select(
            sm.source_badge == DataSourceBadge.LOCAL_HARDWARE
            and sm.connection_state == ConnectionState.FIX_3D,
            time.monotonic(),
        )

    def geometry(self) -> dict[str, Any]:
        data = self.engine.result
        if "site" in data and data["site"] != self.engine.site:
            old, new = data["site"], self.engine.site
            # Do not blank the plot for metre-scale jitter between 1 Hz ticks.
            if (
                not old
                or not new
                or self.active()[0] != "LOCAL HARDWARE"
                or abs(old.lat - new.lat) > 0.0005
                or abs(old.lon - new.lon) > 0.0005
                or abs(old.height - new.height) > 50
            ):
                return dict(gps=[], status="Updating observer")
        if data.get("at") and time.time() - datetime.fromisoformat(data["at"]).timestamp() > 10:
            return dict(gps=[], status="Waiting for fresh predictions")
        return data

    def start(self) -> None:
        self.engine.site = self.observer.manual
        if not self.engine.stop.is_set():
            threading.Thread(target=self.engine.run, daemon=True, name="azelia-orbits").start()
        if self._source:
            self._start_source(self._source)

    def _start_source(self, source: DataSource) -> None:
        if isinstance(source, SimulatorSource):
            source.geometry = self.geometry
        source.start(self._on_line, self._on_state, self._on_bytes)

    def stop(self) -> None:
        self.engine.stop.set()
        with self._transition:
            if self._source:
                self._source.stop()
            self.recorder.stop()

    def switch_source(self, new_source: DataSource) -> None:
        with self._transition:
            # Reader callbacks take _lock. Never join a reader while holding it.
            if self._source:
                self._source.stop()
            with self._lock:
                self.recorder.stop()
                self._source = new_source
                self.observer.reset()
                self.engine.site = self.observer.manual
                self.mask.clear()
                self.history.clear()
                self.connections = 0
                self.last_gsv = 0.0
                self.state_machine.reset_for_source_switch(new_source.badge)
                self._start_source(new_source)

    def set_replay_speed(self, speed: float) -> float:
        with self._lock:
            if isinstance(self._source, ReplaySource):
                self._source.speed = speed
                return self._source.speed
            raise HTTPException(status_code=400, detail="Active source is not REPLAY")

    def _on_line(self, framed: FramedLine, host_utc: datetime, host_mono: float) -> None:
        with self._lock:
            sm = self.state_machine
            epoch = sm.gsv_epoch
            self.state_machine.process_line(framed, host_utc=host_utc, host_mono=host_mono)
            self.recorder.record_line(framed, host_utc=host_utc, host_mono=host_mono)

            live = sm.source_badge == DataSourceBadge.LOCAL_HARDWARE
            if live:
                if sm.connection_state != ConnectionState.FIX_3D:
                    self.observer.reset()
                elif framed.checksum_ok and (framed.sentence_type or "").endswith("GGA"):
                    p = sm.gga_position
                    self.observer.observe(
                        Position(lat=p[0], lon=p[1], height=p[2])
                        if p and abs(p[0]) <= 90 and abs(p[1]) <= 180 and -1000 <= p[2] <= 100000
                        else None,
                        host_mono,
                    )
                self.engine.site = self.active()[1]
            if sm.gsv_epoch != epoch or self.recorder.is_recording:
                snap = sm.snapshot(now_mono=host_mono)
                fix = snap.fix
                if self.recorder.is_recording:
                    self.recorder.maximum = max(self.recorder.maximum, fix.sats_visible)
                    self.recorder.fixed |= fix.fix_type != "NO FIX"
                    if self.recorder.ttff is None:
                        self.recorder.ttff = fix.ttff_s
                if sm.gsv_epoch != epoch:
                    self.last_gsv = host_mono
                    self.history.append(
                        dict(
                            at=host_utc.isoformat(),
                            fix=fix.fix_type,
                            hdop=fix.hdop,
                            vdop=fix.vdop,
                            pdop=fix.pdop,
                        )
                    )
                    self.history = self.history[-120:]
                    if live:
                        received = {s.prn for s in snap.satellites}
                        for row in self.geometry()["gps"]:
                            if row["el"] > 10:
                                key = f"{int(row['az'] // 15)}:{min(8, int(row['el'] // 10))}"
                                cell = self.mask.setdefault(key, [0, 0])
                                cell[0] += int(row["prn"] not in received)
                                cell[1] += 1

    def _on_state(self, state: ConnectionState, port: str | None) -> None:
        with self._lock:
            self.observer.reset()
            self.engine.site = self.observer.manual
            self.last_gsv = 0.0
            if state == ConnectionState.CONNECTED_NO_DATA:
                self.connections += 1
            self.state_machine.set_connection_state(state, port=port)

    def _on_bytes(self, count: int) -> None:
        with self._lock:
            self.state_machine.ingest_bytes_count(count)

    def snapshot(self) -> TelemetrySnapshot:
        with self._lock:
            replay_speed = self._source.speed if isinstance(self._source, ReplaySource) else 1.0
            replay_progress = (
                self._source.progress if isinstance(self._source, ReplaySource) else None
            )
            return self.state_machine.snapshot(
                recording=self.recorder.is_recording,
                recording_session_id=self.recorder.active_session_id,
                replay_speed=replay_speed,
                replay_progress=replay_progress,
            )


def create_app(
    runtime: AzeliaRuntime | None = None,
    frontend_dist: Path | None = None,
) -> FastAPI:
    """Create the FastAPI application with WebSocket broadcast loop and REST endpoints."""
    rt = runtime or AzeliaRuntime()

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        rt.start()
        stop_event = asyncio.Event()

        async def broadcaster() -> None:
            while not stop_event.is_set():
                if rt._ws_clients:
                    payload = rt.snapshot().model_dump(mode="json")
                    dead: list[WebSocket] = []
                    for ws in list(rt._ws_clients):
                        try:
                            await ws.send_json(payload)
                        except Exception:
                            dead.append(ws)
                    for ws in dead:
                        rt._ws_clients.discard(ws)
                # <= 5 Hz broadcast cadence (0.25 s = 4 Hz)
                with suppress(TimeoutError):
                    await asyncio.wait_for(stop_event.wait(), timeout=0.25)

        task = asyncio.create_task(broadcaster())
        try:
            yield
        finally:
            stop_event.set()
            await task
            rt.stop()

    app = FastAPI(title="Azelia Observatory", version=__version__, lifespan=lifespan)
    app.state.runtime = rt

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health")
    def health() -> dict[str, Any]:
        with suppress(ImportError):
            from dotenv import load_dotenv

            load_dotenv()
        provider = os.environ.get("AZELIA_IMAGERY_PROVIDER", "offline")
        token = os.environ.get("AZELIA_CESIUM_ION_TOKEN", "")
        imagery: dict[str, str] = {"provider": provider}
        if provider == "cesium-ion" and token:
            imagery["token"] = token
        return {
            "status": "ok",
            "version": __version__,
            "globe": (dist_dir / "cesium" / "Cesium.js").is_file()
            or (dist_dir.parent / "public" / "cesium" / "Cesium.js").is_file(),
            "imagery": imagery,
        }

    @app.get("/api/state", response_model=TelemetrySnapshot)
    def get_state() -> TelemetrySnapshot:
        return rt.snapshot()

    @app.post("/api/observer")
    def observer(p: Position | None = None) -> dict[str, bool]:
        with rt._lock:
            rt.observer.save(p)
            rt.engine.site = rt.active()[1]
            rt.mask.clear()
            if isinstance(rt._source, SimulatorSource):
                rt.state_machine.reset_for_source_switch(rt._source.badge)
                rt.state_machine.set_connection_state(ConnectionState.CONNECTED_NO_DATA, port="SIM")
                rt.history.clear()
                rt.last_gsv = 0.0
        return {"saved": bool(p)}

    @app.get("/api/orbit")
    def orbit() -> dict[str, Any]:
        with rt._lock:
            source, pos = rt.active()
            rt.engine.site = pos
            data = rt.geometry().copy()
            data.pop("site", None)
            private = rt.state_machine.privacy_mode
            fresh = bool(rt.last_gsv and time.monotonic() - rt.last_gsv < 3)
            return dict(
                **data,
                source=source,
                observer=pos.display(private) if pos else None,
                mask=rt.mask.copy(),
                fresh=fresh,
                history=rt.history.copy(),
                reconnects=max(0, rt.connections - 1),
            )

    @app.get("/api/tracks")
    def tracks(sat: str | None = None) -> dict[str, Any]:
        rt.engine.want_tracks = time.time() + 20
        out = dict(rt.engine.paths)
        if sat:
            out["selected"] = rt.engine.track_for(sat)
            out["selected_id"] = sat
        return out

    @app.post("/api/replay/seek")
    def seek(req: Seek) -> dict[str, float]:
        src = rt._source
        if not isinstance(src, ReplaySource) or rt.recorder.is_recording:
            raise HTTPException(409, "Requires idle replay")
        rt.switch_source(ReplaySource(src.file_path, src.speed, fraction=req.fraction))
        return {"fraction": req.fraction}

    @app.get("/api/ports")
    def get_ports() -> list[dict[str, Any]]:
        return [
            {
                "device": p.device,
                "description": p.description,
                "vid": f"{p.vid:04X}" if p.vid is not None else None,
                "pid": f"{p.pid:04X}" if p.pid is not None else None,
                "is_ch340": p.is_ch340,
            }
            for p in list_serial_ports()
        ]

    @app.post("/api/source")
    def switch_source(req: SourceSwitchRequest) -> dict[str, str]:
        if req.mode == "serial":
            rt.switch_source(SerialSource(port=req.port))
        elif req.mode == "simulator":
            rt.switch_source(SimulatorSource())
        elif req.mode == "replay":
            if not req.file_path:
                raise HTTPException(status_code=400, detail="file_path is required for replay")
            path = Path(req.file_path)
            if (
                not path.is_file()
                or path.suffix.lower() != ".nmea"
                or not path.resolve().is_relative_to(rt.recorder.recordings_dir.resolve())
            ):
                raise HTTPException(status_code=404, detail=f"Replay file not found: {path}")
            rt.switch_source(ReplaySource(file_path=path, speed=req.speed))
        return {"status": "switched", "mode": req.mode}

    @app.post("/api/privacy")
    def set_privacy(req: PrivacyRequest) -> dict[str, bool]:
        with rt._lock:
            rt.state_machine.privacy_mode = req.enabled
        return {"privacy_mode": req.enabled}

    @app.post("/api/recording/start")
    def start_recording() -> dict[str, str]:
        with rt._lock:
            snap = rt.snapshot()
            session_id = rt.recorder.start(snap.source_badge.value)
            # Seed device channel with any [GENESIS]/[SCAN] boot lines already in buffer
            for dev_line in snap.recent_device:
                rt.recorder.record_line(
                    frame_record(dev_line.raw),
                    datetime.fromisoformat(dev_line.host_utc),
                    dev_line.host_mono,
                )
        return {"session_id": session_id}

    @app.post("/api/recording/stop")
    def stop_recording() -> dict[str, Any]:
        with rt._lock:
            summary = rt.recorder.stop()
        if summary is None:
            return {"stopped": False}
        return {"stopped": True, "session": summary.__dict__}

    @app.get("/api/sessions")
    def list_sessions() -> list[dict[str, Any]]:
        return [s.__dict__ for s in rt.recorder.list_sessions()]

    @app.post("/api/replay/speed")
    def set_replay_speed(req: ReplaySpeedRequest) -> dict[str, float]:
        speed = rt.set_replay_speed(req.speed)
        return {"speed": speed}

    @app.get("/api/export/json")
    def export_json(privacy_mode: bool = Query(default=True)) -> PlainTextResponse:
        with rt._lock:
            snap_dict = rt.snapshot().model_dump(mode="json")
            source, position = rt.active()
            snap_dict["observer_source"] = source
            snap_dict["observer"] = position.display(privacy_mode) if position else None
        body = export_snapshot_json(snap_dict, privacy_mode=privacy_mode)
        return PlainTextResponse(
            content=body,
            media_type="application/json",
            headers={"Content-Disposition": 'attachment; filename="azelia_snapshot.json"'},
        )

    @app.get("/api/export/csv")
    def export_csv() -> PlainTextResponse:
        sats = [s.model_dump(mode="json") for s in rt.snapshot().satellites]
        body = export_satellites_csv(sats)
        return PlainTextResponse(
            content=body,
            media_type="text/csv",
            headers={"Content-Disposition": 'attachment; filename="azelia_satellites.csv"'},
        )

    @app.websocket("/ws")
    async def websocket_endpoint(ws: WebSocket) -> None:
        origin = ws.headers.get("origin")
        if origin and origin not in {
            "http://" + ws.headers.get("host", ""),
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        }:
            await ws.close(code=1008)
            return
        await ws.accept()
        rt._ws_clients.add(ws)
        try:
            await ws.send_json(rt.snapshot().model_dump(mode="json"))
            while True:
                # Keep connection alive; ignore any client ping text
                await ws.receive_text()
        except WebSocketDisconnect:
            pass
        finally:
            rt._ws_clients.discard(ws)

    # Serve built Vite frontend if present
    dist_dir = frontend_dist or (Path(__file__).resolve().parents[2] / "frontend" / "dist")
    if dist_dir.exists() and (dist_dir / "index.html").exists():
        if (dist_dir / "cesium").is_dir():
            app.mount("/cesium", StaticFiles(directory=dist_dir / "cesium"), name="cesium")
        assets_dir = dist_dir / "assets"
        if assets_dir.exists():
            app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

        @app.get("/{full_path:path}")
        def spa_fallback(full_path: str) -> FileResponse:
            candidate = dist_dir / full_path
            if (
                full_path
                and candidate.resolve().is_relative_to(dist_dir.resolve())
                and candidate.is_file()
            ):
                return FileResponse(candidate)
            return FileResponse(dist_dir / "index.html")

    return app
