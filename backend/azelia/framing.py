"""Byte-stream framing, NMEA checksum validation, and device-line splitting."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

_GENESIS_BAUD_RE = re.compile(r"\[GENESIS\]\s+GPS locked at\s+(\d+)\s+baud", re.IGNORECASE)
_NMEA_SENTENCE_RE = re.compile(r"^(\$[A-Z0-9]{5}.*)\*([0-9A-Fa-f]{2})$")


@dataclass(frozen=True)
class FramedLine:
    """Classified line extracted from a serial, replay, or simulator byte stream."""

    kind: Literal["nmea", "device", "error"]
    raw: str
    sentence_type: str | None = None
    checksum_ok: bool | None = None
    detected_baud: int | None = None


def compute_nmea_checksum(payload: str) -> int:
    """Compute XOR checksum over the characters between '$' and '*'."""
    acc = 0
    for ch in payload:
        acc ^= ord(ch)
    return acc


def validate_nmea_line(line: str) -> tuple[bool, str | None]:
    """Validate NMEA 0183 ``*HH`` checksum and extract sentence type (e.g. ``GPRMC``)."""
    match = _NMEA_SENTENCE_RE.match(line)
    if not match:
        return False, None
    body, hex_sum = match.group(1), match.group(2)
    # Checksum covers everything strictly between '$' and '*'
    expected = compute_nmea_checksum(body[1:])
    try:
        actual = int(hex_sum, 16)
    except ValueError:
        return False, None
    sentence_type = body[1:6] if len(body) >= 6 else None
    return expected == actual, sentence_type


def classify_line(raw_line: str) -> FramedLine:
    """Classify a single stripped line as NMEA, Arduino [GENESIS]/[SCAN] diagnostic, or error."""
    line = raw_line.strip()
    if not line:
        return FramedLine(kind="error", raw=raw_line)

    if line.startswith("[GENESIS]") or line.startswith("[SCAN]"):
        baud_match = _GENESIS_BAUD_RE.search(line)
        detected_baud = int(baud_match.group(1)) if baud_match else None
        return FramedLine(
            kind="device",
            raw=line,
            detected_baud=detected_baud,
        )

    # Sometimes an Arduino boot/reset leaves a partial prefix before '$'; recover if '$GP'/'$GN'
    if not line.startswith("$"):
        dollar_idx = line.find("$")
        if (
            dollar_idx != -1
            and len(line) - dollar_idx >= 6
            and line[dollar_idx + 1 : dollar_idx + 3].isalpha()
        ):
            line = line[dollar_idx:]
        else:
            return FramedLine(kind="error", raw=line)

    checksum_ok, sentence_type = validate_nmea_line(line)
    return FramedLine(
        kind="nmea",
        raw=line,
        sentence_type=sentence_type,
        checksum_ok=checksum_ok,
    )


class StreamFramer:
    """Incremental byte-stream framer that tolerates arbitrary binary noise."""

    def __init__(self, max_buffer_bytes: int = 8192) -> None:
        self._buffer = bytearray()
        self._max_buffer_bytes = max_buffer_bytes

    def feed(self, chunk: bytes) -> list[FramedLine]:
        """Append raw bytes and return all complete classified lines."""
        if not chunk:
            return []

        self._buffer.extend(chunk)
        # Guard against unbounded memory growth if a stream has no newlines (e.g. wrong baud)
        if len(self._buffer) > self._max_buffer_bytes:
            overflow = bytes(self._buffer)
            self._buffer.clear()
            decoded = overflow.decode("ascii", errors="replace").strip()
            return [FramedLine(kind="error", raw=decoded)] if decoded else []

        lines: list[FramedLine] = []
        while True:
            nl_idx = self._buffer.find(b"\n")
            if nl_idx == -1:
                break
            raw_bytes = bytes(self._buffer[:nl_idx])
            del self._buffer[: nl_idx + 1]
            text = raw_bytes.decode("ascii", errors="replace").rstrip("\r\n")
            if not text.strip():
                continue
            lines.append(classify_line(text))
        return lines

    def reset(self) -> None:
        """Clear any buffered partial line."""
        self._buffer.clear()


def frame_record(raw: str) -> FramedLine:
    """Route a single stored record through the serial byte decoder."""
    lines = StreamFramer().feed((raw + "\r\n").encode("ascii", errors="replace"))
    return lines[0] if len(lines) == 1 else FramedLine(kind="error", raw=raw)
