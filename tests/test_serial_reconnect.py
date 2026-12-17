"""Tests for SerialSource unplug -> DISCONNECTED -> replug -> auto-recover."""

import time

import serial

from skynet.models import ConnectionState
from skynet.sources.serial_source import PortInfo, SerialSource


class _FakeSerial:
    def __init__(self, script: list[bytes | Exception]) -> None:
        self._script = list(script)

    def read(self, _size: int) -> bytes:
        if not self._script:
            time.sleep(0.05)
            return b""
        item = self._script.pop(0)
        if isinstance(item, Exception):
            raise item
        return item

    def close(self) -> None:
        return None


def test_serial_unplug_transitions_to_disconnected_and_recovers_on_replug() -> None:
    states: list[ConnectionState] = []
    lines: list[str] = []
    phase = {"step": 0}

    def fake_ports() -> list[PortInfo]:
        if phase["step"] == 1:
            return []  # Unplugged
        return [
            PortInfo(
                device="COM8",
                description="USB-SERIAL CH340",
                vid=0x1A86,
                pid=0x7523,
                is_ch340=True,
            )
        ]

    def fake_serial_factory(**_kwargs: object) -> _FakeSerial:
        if phase["step"] == 0:
            # Emit one valid line, then simulate USB unplug SerialException
            return _FakeSerial(
                [
                    b"$GPGSV,1,1,00*79\r\n",
                    serial.SerialException("Device unplugged"),
                ]
            )
        return _FakeSerial([b"$GPRMC,,V,,,,,,,,,,N*53\r\n"])

    src = SerialSource(
        read_timeout_s=0.05,
        serial_factory=fake_serial_factory,
        ports_lister=fake_ports,
    )
    src.start(
        on_line=lambda framed, _u, _m: lines.append(framed.raw),
        on_state=lambda st, _p: states.append(st),
        on_bytes=lambda _n: None,
    )

    # Wait for initial line + disconnect
    deadline = time.monotonic() + 2.0
    while ConnectionState.DISCONNECTED not in states and time.monotonic() < deadline:
        time.sleep(0.05)
    assert ConnectionState.DISCONNECTED in states

    # Simulate replug
    phase["step"] = 2
    deadline = time.monotonic() + 2.5
    while len(lines) < 2 and time.monotonic() < deadline:
        time.sleep(0.05)

    src.stop()
    assert len(lines) >= 2
    assert states[-1] == ConnectionState.CONNECTED_NO_DATA
