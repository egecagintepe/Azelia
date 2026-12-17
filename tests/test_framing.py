"""Tests for StreamFramer, NMEA checksums, [GENESIS]/[SCAN] lines, and binary garbage."""

from azelia.framing import StreamFramer, classify_line, compute_nmea_checksum


def test_real_capture_lines_classify_with_valid_checksums() -> None:
    lines = [
        "$GPRMC,,V,,,,,,,,,,N*53",
        "$GPVTG,,,,,,,,,N*30",
        "$GPGGA,,,,,,0,00,99.99,,,,,,*48",
        "$GPGSA,A,1,,,,,,,,,,,,,99.99,99.99,99.99*30",
        "$GPGSV,1,1,00*79",
        "$GPGLL,,,,,,V,N*64",
    ]
    for raw in lines:
        framed = classify_line(raw)
        assert framed.kind == "nmea"
        assert framed.checksum_ok is True
        assert framed.sentence_type is not None


def test_genesis_and_scan_lines_extracted_without_error() -> None:
    scan = classify_line("[SCAN] 9600 baud | bytes=412 printable=412 $GP=6")
    assert scan.kind == "device"
    assert scan.detected_baud is None

    locked = classify_line("[GENESIS] GPS locked at 9600 baud. Raw NMEA passthrough:")
    assert locked.kind == "device"
    assert locked.detected_baud == 9600


def test_corrupted_checksum_and_binary_garbage_do_not_crash() -> None:
    framer = StreamFramer()
    chunk = (
        b"\xff\xfe\x00\x80random binary garbage\r\n"
        b"$GPGGA,,,,,,0,00,99.99,,,,,,*FF\r\n"
        b"[SCAN] Round 1\r\n"
        b"$GPGSV,1,1,00*79\r\n"
    )
    results = framer.feed(chunk)
    assert len(results) == 4
    assert results[0].kind == "error"
    assert results[1].kind == "nmea" and results[1].checksum_ok is False
    assert results[2].kind == "device"
    assert results[3].kind == "nmea" and results[3].checksum_ok is True


def test_compute_nmea_checksum_matches_known_sentence() -> None:
    assert compute_nmea_checksum("GPGSV,1,1,00") == 0x79
