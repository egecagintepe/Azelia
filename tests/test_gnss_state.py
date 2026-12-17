"""Tests for GnssStateMachine: real cold-start fixture, multi-part GSV, DOPs, and errors."""

from pathlib import Path

from azelia.framing import classify_line, compute_nmea_checksum
from azelia.gnss import GnssStateMachine
from azelia.models import ConnectionState

FIXTURES = Path(__file__).parent / "fixtures"


def _nmea(body: str) -> str:
    return f"${body}*{compute_nmea_checksum(body):02X}"


def test_real_cold_start_fixture_renders_no_fix_zero_visible_and_none_dops() -> None:
    sm = GnssStateMachine()
    sm.set_connection_state(ConnectionState.CONNECTED_NO_DATA, port="COM8", now_mono=10.0)

    for line in (FIXTURES / "real_cold_start.nmea").read_text(encoding="utf-8").splitlines():
        sm.process_line(classify_line(line), host_mono=11.0)

    snap = sm.snapshot(now_mono=11.0)
    assert snap.connection_state == ConnectionState.NMEA_OK_NO_FIX
    assert snap.fix.fix_type == "NO FIX"
    assert snap.fix.sats_visible == 0
    assert snap.fix.sats_used == 0
    assert snap.fix.hdop is None
    assert snap.fix.vdop is None
    assert snap.fix.pdop is None
    assert snap.stats.checksum_errors == 0
    assert snap.stats.garbled_lines == 0


def test_multipart_gsv_assembly_11_satellites_and_out_of_order() -> None:
    sm = GnssStateMachine()
    sm.set_connection_state(ConnectionState.CONNECTED_NO_DATA, port="COM8", now_mono=1.0)

    # First feed valid 3D fix sentences from fixture (with valid checksums recomputed if needed)
    gsv1 = _nmea("GPGSV,3,1,11,05,42,115,34,13,68,240,41,15,51,045,38,18,23,310,29")
    gsv2 = _nmea("GPGSV,3,2,11,20,74,185,44,24,19,078,27,29,12,215,22,33,38,162,31")
    gsv3 = _nmea("GPGSV,3,3,11,07,08,340,,11,,,24,19,55,090,33")
    gsa = _nmea("GPGSA,A,3,05,13,15,18,20,24,,,,,,,2.15,1.25,1.75")
    gga = _nmea("GPGGA,123519.00,3955.2480,N,03251.2460,E,1,06,1.25,890.0,M,38.2,M,,")

    # Out-of-order GSV delivery: 2/3, 1/3, 3/3
    for raw in (gsa, gga, gsv2, gsv1):
        sm.process_line(classify_line(raw), host_mono=2.0)
    # Not yet committed until 3/3 arrives
    assert sm.snapshot(now_mono=2.0).fix.sats_visible == 0

    sm.process_line(classify_line(gsv3), host_mono=2.1)
    snap = sm.snapshot(now_mono=2.1)
    assert snap.connection_state == ConnectionState.FIX_3D
    assert snap.fix.sats_visible == 11
    assert snap.fix.sats_used == 6
    assert snap.fix.hdop == 1.25
    assert snap.fix.vdop == 1.75
    assert snap.fix.pdop == 2.15
    assert snap.fix.ttff_s is not None

    sbas = [s for s in snap.satellites if s.prn == 33][0]
    assert sbas.sbas is True
    assert sbas.constellation == "SBAS"

    no_pos = [s for s in snap.satellites if s.prn == 11][0]
    assert no_pos.elevation is None
    assert no_pos.azimuth is None
    assert no_pos.snr == 24.0


def test_partial_gsv_group_discarded_when_new_cycle_starts() -> None:
    sm = GnssStateMachine()
    # Incomplete cycle: only 1 of 2
    sm.process_line(classify_line(_nmea("GPGSV,2,1,05,05,42,115,34,13,68,240,41")), host_mono=1.0)
    assert sm.snapshot(now_mono=1.0).fix.sats_visible == 0

    # New cycle starts and completes with 1 message (2 satellites)
    sm.process_line(classify_line(_nmea("GPGSV,1,1,02,07,20,100,30,08,30,200,32")), host_mono=2.0)
    snap = sm.snapshot(now_mono=2.0)
    assert snap.fix.sats_visible == 2
    assert [s.prn for s in snap.satellites] == [7, 8]


def test_corrupted_and_scan_lines_counted_without_crash() -> None:
    sm = GnssStateMachine()
    sm.process_line(
        classify_line("[SCAN] 9600 baud | bytes=100 printable=100 $GP=2"), host_mono=1.0
    )
    sm.process_line(
        classify_line("[GENESIS] GPS locked at 9600 baud. Raw NMEA passthrough:"), host_mono=1.1
    )
    sm.process_line(classify_line("$GPGGA,,,,,,0,00,99.99,,,,,,*00"), host_mono=1.2)
    sm.process_line(classify_line("not nmea garbage"), host_mono=1.3)

    snap = sm.snapshot(now_mono=1.3)
    assert snap.stats.gps_baud == 9600
    assert snap.stats.checksum_errors == 1
    assert snap.stats.garbled_lines == 1
    assert len(snap.recent_device) == 2


def test_real_indoor_prn04_no_azel_is_kept_as_visible() -> None:
    sm = GnssStateMachine()
    sm.set_connection_state(ConnectionState.CONNECTED_NO_DATA, port="COM8", now_mono=1.0)

    lines = (FIXTURES / "real_indoor_prn04_no_azel.nmea").read_text(encoding="utf-8").splitlines()
    for idx, raw in enumerate(lines):
        sm.process_line(classify_line(raw), host_mono=2.0 + idx)

    snap = sm.snapshot(now_mono=3.0)
    assert snap.connection_state == ConnectionState.NMEA_OK_NO_FIX
    assert snap.fix.sats_visible == 1
    assert snap.fix.sats_used == 0
    assert len(snap.satellites) == 1
    sat = snap.satellites[0]
    assert sat.prn == 4
    assert sat.elevation is None
    assert sat.azimuth is None
    assert sat.snr == 11.0
    assert sat.used is False


def test_satellite_with_azel_and_empty_snr_is_kept() -> None:
    sm = GnssStateMachine()
    sm.process_line(classify_line(_nmea("GPGSV,1,1,01,04,45,120,")), host_mono=1.0)

    snap = sm.snapshot(now_mono=1.0)
    assert snap.fix.sats_visible == 1
    assert len(snap.satellites) == 1
    sat = snap.satellites[0]
    assert sat.prn == 4
    assert sat.elevation == 45.0
    assert sat.azimuth == 120.0
    assert sat.snr is None

