import type { ConnectionState, DataSourceBadge, PortDescriptor, TelemetrySnapshot } from "../types";

interface Props {
  snapshot: TelemetrySnapshot;
  wsConnected: boolean;
  ports: PortDescriptor[];
  onSwitchSource: (mode: "serial" | "simulator", port?: string) => void;
  onTogglePrivacy: (enabled: boolean) => void;
}

function sourceBadgeClass(badge: DataSourceBadge): string {
  switch (badge) {
    case "LOCAL HARDWARE":
      return "badge badge-hw";
    case "SIMULATED":
      return "badge badge-sim";
    case "REPLAY":
      return "badge badge-replay";
    default:
      return "badge badge-muted";
  }
}

function connBadgeClass(state: ConnectionState): string {
  switch (state) {
    case "3D FIX":
    case "2D FIX":
      return "badge badge-hw";
    case "NMEA OK / NO FIX":
    case "CONNECTED / NO DATA":
      return "badge badge-warn";
    case "DISCONNECTED":
    case "PORT NOT FOUND":
      return "badge badge-bad";
  }
}

export function StatusBar({
  snapshot,
  wsConnected,
  ports,
  onSwitchSource,
  onTogglePrivacy,
}: Props) {
  const { stats, connection_state, source_badge, recording, privacy_mode } = snapshot;

  return (
    <header className="status-bar">
      <div className="status-group">
        <span className="brand">AZELIA // MISSION CONTROL</span>
        <span className={sourceBadgeClass(source_badge)}>{source_badge}</span>
        <span className={connBadgeClass(connection_state)}>{connection_state}</span>
        {recording && <span className="badge badge-bad">● REC</span>}
        {!wsConnected && <span className="badge badge-bad">WS OFFLINE</span>}
      </div>

      <div className="status-group">
        <span className="metric-chip">
          PORT <strong>{stats.port ?? "—"}</strong>
        </span>
        <span className="metric-chip">
          GPS BAUD <strong>{stats.gps_baud ?? "—"}</strong>
        </span>
        <span className="metric-chip">
          UPTIME <strong>{stats.uptime_s.toFixed(0)}s</strong>
        </span>
        <span className="metric-chip">
          RATE <strong>{stats.lines_per_s.toFixed(1)} L/s</strong>
        </span>
        <span className="metric-chip">
          CSUM ERR{" "}
          <strong style={{ color: stats.checksum_errors > 0 ? "var(--bad)" : undefined }}>
            {stats.checksum_errors}
          </strong>
        </span>
      </div>

      <div className="status-group">
        <button
          type="button"
          className={privacy_mode ? "active" : ""}
          onClick={() => onTogglePrivacy(!privacy_mode)}
          title="Mask/round coordinates in UI and exports"
        >
          {privacy_mode ? "Privacy: ON" : "Privacy: OFF"}
        </button>

        <select
          aria-label="Serial port"
          value=""
          onChange={(e) => {
            if (e.target.value === "__SIM__") {
              onSwitchSource("simulator");
            } else if (e.target.value === "__AUTO__") {
              onSwitchSource("serial");
            } else if (e.target.value) {
              onSwitchSource("serial", e.target.value);
            }
          }}
        >
          <option value="" disabled>
            Switch Source...
          </option>
          <option value="__AUTO__">Serial (Auto CH340)</option>
          {ports.map((p) => (
            <option key={p.device} value={p.device}>
              {p.device} {p.is_ch340 ? "(CH340)" : ""}
            </option>
          ))}
          <option value="__SIM__">Simulator (SIMULATED)</option>
        </select>
      </div>
    </header>
  );
}
