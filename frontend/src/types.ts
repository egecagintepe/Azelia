export type DataSourceBadge =
  "LOCAL HARDWARE" | "ORBITAL CALCULATION" | "INTERNET API" | "SIMULATED" | "REPLAY";

export type ConnectionState =
  | "PORT NOT FOUND"
  | "DISCONNECTED"
  | "CONNECTED / NO DATA"
  | "NMEA OK / NO FIX"
  | "2D FIX"
  | "3D FIX";

export interface SatelliteInfo {
  prn: number;
  constellation: string;
  elevation: number | null;
  azimuth: number | null;
  snr: number | null;
  used: boolean;
  sbas: boolean;
}

export interface GnssTimeInfo {
  gps_utc: string | null;
  pc_utc: string;
  offset_ms: number | null;
  leap_second_warning: boolean;
  caveat: string;
}

export interface FixInfo {
  fix_type: "NO FIX" | "2D" | "3D";
  latitude: number | null;
  longitude: number | null;
  altitude_m: number | null;
  speed_knots: number | null;
  speed_kmh: number | null;
  course_deg: number | null;
  hdop: number | null;
  vdop: number | null;
  pdop: number | null;
  sats_used: number;
  sats_visible: number;
  ttff_s: number | null;
  scatter_points: [number, number][];
}

export interface StatsInfo {
  uptime_s: number;
  lines_per_s: number;
  bytes_per_s: number;
  total_lines: number;
  checksum_errors: number;
  garbled_lines: number;
  gps_baud: number | null;
  port: string | null;
}

export interface ConsoleLine {
  seq: number;
  kind: "nmea" | "device" | "error";
  sentence_type: string | null;
  raw: string;
  checksum_ok: boolean | null;
  host_utc: string;
  host_mono: number;
}

export interface SnrSample {
  ts: number;
  avg_snr: number | null;
  max_snr: number | null;
  sats_with_snr: number;
  per_prn: Record<string, number>;
}

export interface TelemetrySnapshot {
  source_badge: DataSourceBadge;
  connection_state: ConnectionState;
  privacy_mode: boolean;
  recording: boolean;
  recording_session_id: string | null;
  replay_speed: number;
  replay_progress: number | null;
  fix: FixInfo;
  time: GnssTimeInfo;
  satellites: SatelliteInfo[];
  snr_history: SnrSample[];
  stats: StatsInfo;
  recent_nmea: ConsoleLine[];
  recent_device: ConsoleLine[];
}

export interface SessionSummary {
  session_id: string;
  started_utc: string;
  ended_utc: string | null;
  source_badge: string;
  nmea_path: string;
  line_count: number;
  max_sats: number | null;
  fixed: boolean | null;
  ttff: number | null;
}

export interface PortDescriptor {
  device: string;
  description: string;
  vid: string | null;
  pid: string | null;
  is_ch340: boolean;
}
