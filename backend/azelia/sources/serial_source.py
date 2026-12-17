"""Receive-only serial data source with CH340 auto-detection and reconnect backoff."""

from __future__ import annotations

import contextlib
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import serial
from serial.tools import list_ports

from azelia.framing import StreamFramer
from azelia.models import ConnectionState, DataSourceBadge
from azelia.sources.base import BytesCallback, DataSource, LineCallback, StateCallback

CH340_VID = 0x1A86
CH340_PID = 0x7523


@dataclass(frozen=True)
class PortInfo:
    """Serial port descriptor returned to API/CLI."""

    device: str
    description: str
    vid: int | None
    pid: int | None
    is_ch340: bool


def list_serial_ports() -> list[PortInfo]:
    """Enumerate available serial ports, flagging CH340 (1A86:7523) devices."""
    result: list[PortInfo] = []
    for p in list_ports.comports():
        is_ch340 = p.vid == CH340_VID and p.pid == CH340_PID
        result.append(
            PortInfo(
                device=p.device,
                description=p.description or "",
                vid=p.vid,
                pid=p.pid,
                is_ch340=is_ch340,
            )
        )
    return result


def detect_ch340_port(ports: list[PortInfo] | None = None) -> str | None:
    """Return the first CH340 (VID:PID 1A86:7523) port device name, or None."""
    candidates = list_serial_ports() if ports is None else ports
    for p in candidates:
        if p.is_ch340:
            return p.device
    return None


class SerialSource(DataSource):
    """Receive-only serial reader thread. Never writes to the GPS/Arduino."""

    def __init__(
        self,
        port: str | None = None,
        usb_baud: int = 115200,
        read_timeout_s: float = 0.5,
        serial_factory: Callable[..., Any] = serial.Serial,
        ports_lister: Callable[[], list[PortInfo]] = list_serial_ports,
    ) -> None:
        self._requested_port = port
        self._usb_baud = usb_baud
        self._read_timeout_s = read_timeout_s
        self._serial_factory = serial_factory
        self._ports_lister = ports_lister

        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None
        self._framer = StreamFramer()

    @property
    def badge(self) -> DataSourceBadge:
        return DataSourceBadge.LOCAL_HARDWARE

    def start(
        self,
        on_line: LineCallback,
        on_state: StateCallback,
        on_bytes: BytesCallback,
    ) -> None:
        if self._thread is not None and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._thread = threading.Thread(
            target=self._run_loop,
            args=(on_line, on_state, on_bytes),
            name="azelia-serial",
            daemon=True,
        )
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread is not None:
            self._thread.join(timeout=2.5)
            self._thread = None

    def _resolve_port(self) -> str | None:
        ports = self._ports_lister()
        if self._requested_port:
            available = {p.device for p in ports}
            return self._requested_port if self._requested_port in available else None
        return detect_ch340_port(ports)

    def _run_loop(
        self,
        on_line: LineCallback,
        on_state: StateCallback,
        on_bytes: BytesCallback,
    ) -> None:
        backoff_s = 0.5
        while not self._stop_event.is_set():
            target_port = self._resolve_port()
            if target_port is None:
                on_state(ConnectionState.PORT_NOT_FOUND, self._requested_port)
                self._stop_event.wait(backoff_s)
                backoff_s = min(backoff_s * 1.5, 3.0)
                continue

            ser: Any = None
            try:
                ser = self._serial_factory(
                    port=target_port,
                    baudrate=self._usb_baud,
                    timeout=self._read_timeout_s,
                )
                self._framer.reset()
                backoff_s = 0.5
                on_state(ConnectionState.CONNECTED_NO_DATA, target_port)

                while not self._stop_event.is_set():
                    chunk = ser.read(256)
                    if chunk:
                        on_bytes(len(chunk))
                        now_utc = datetime.now(UTC)
                        now_mono = time.monotonic()
                        for framed in self._framer.feed(chunk):
                            on_line(framed, now_utc, now_mono)
            except (serial.SerialException, OSError):
                on_state(ConnectionState.DISCONNECTED, target_port)
            finally:
                if ser is not None:
                    with contextlib.suppress(Exception):
                        ser.close()

            if not self._stop_event.is_set():
                self._stop_event.wait(backoff_s)
                backoff_s = min(backoff_s * 1.5, 3.0)
