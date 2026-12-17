import type { DataSourceBadge, FixInfo, SatelliteInfo } from "../types";

interface Props {
  fix: FixInfo;
  satellites: SatelliteInfo[];
  privacyMode: boolean;
  sourceBadge: DataSourceBadge;
}

function fmtCoord(
  val: number | null,
  privacyMode: boolean,
  suffixPos: string,
  suffixNeg: string,
): string {
  if (val === null) return "n/a";
  const hemi = val >= 0 ? suffixPos : suffixNeg;
  const abs = Math.abs(val);
  if (privacyMode) {
    return `${abs.toFixed(1)}•••° ${hemi}`;
  }
  return `${abs.toFixed(6)}° ${hemi}`;
}

function fmtDop(val: number | null): string {
  return val === null ? "n/a" : val.toFixed(2);
}

export function FixPanel({ fix, satellites, privacyMode, sourceBadge }: Props) {
  const satsUsed = satellites.filter((s) => s.used).length;
  const satsVisible = satellites.length;
  // Compute scatter plot points normalized to bounding box
  const pts = fix.scatter_points;
  let scatterSvg: { x: number; y: number }[] = [];
  if (pts.length > 0 && !privacyMode) {
    const lats = pts.map((p) => p[0]);
    const lons = pts.map((p) => p[1]);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLon = Math.min(...lons);
    const maxLon = Math.max(...lons);
    const span = Math.max(maxLat - minLat, maxLon - minLon, 0.00002);
    const midLat = (minLat + maxLat) / 2;
    const midLon = (minLon + maxLon) / 2;
    scatterSvg = pts.map(([lat, lon]) => ({
      x: 50 + ((lon - midLon) / span) * 76,
      y: 50 - ((lat - midLat) / span) * 76,
    }));
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <span className="panel-title">Fix & Navigation</span>
        <span className="badge badge-muted">{sourceBadge}</span>
      </div>

      <div className="kv-grid">
        <div className="kv-item">
          <span className="kv-label">Fix Type</span>
          <span className="kv-value">{fix.fix_type}</span>
        </div>
        <div className="kv-item">
          <span className="kv-label">Satellites (Used / Vis)</span>
          <span className="kv-value">
            {satsUsed} / {satsVisible}
          </span>
        </div>
        <div className="kv-item">
          <span className="kv-label">Latitude</span>
          <span className="kv-value">{fmtCoord(fix.latitude, privacyMode, "N", "S")}</span>
        </div>
        <div className="kv-item">
          <span className="kv-label">Longitude</span>
          <span className="kv-value">{fmtCoord(fix.longitude, privacyMode, "E", "W")}</span>
        </div>
        <div className="kv-item">
          <span className="kv-label">Altitude (MSL)</span>
          <span className="kv-value">
            {fix.altitude_m !== null ? `${fix.altitude_m.toFixed(1)} m` : "n/a"}
          </span>
        </div>
        <div className="kv-item">
          <span className="kv-label">Speed / Course</span>
          <span className="kv-value">
            {fix.speed_kmh !== null ? `${fix.speed_kmh.toFixed(1)} km/h` : "n/a"}
            {fix.course_deg !== null ? ` @ ${fix.course_deg.toFixed(0)}°` : ""}
          </span>
        </div>
        <div className="kv-item">
          <span className="kv-label">HDOP / VDOP / PDOP</span>
          <span className="kv-value">
            {fmtDop(fix.hdop)} / {fmtDop(fix.vdop)} / {fmtDop(fix.pdop)}
          </span>
        </div>
        <div className="kv-item">
          <span className="kv-label">TTFF</span>
          <span className="kv-value">
            {fix.ttff_s !== null ? `${fix.ttff_s.toFixed(1)} s` : "n/a"}
          </span>
        </div>
      </div>

      <div
        style={{
          borderTop: "1px solid var(--panel-border)",
          paddingTop: "6px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div>
          <div style={{ fontSize: "10px", color: "var(--muted)" }}>
            POSITION SCATTER ({pts.length} FIXES)
          </div>
          <div style={{ fontSize: "11px", color: "var(--muted)" }}>
            {privacyMode
              ? "Hidden while Privacy Mode is ON"
              : pts.length === 0
                ? "Waiting for valid fixes..."
                : "Relative stability plot"}
          </div>
        </div>
        <svg
          width={88}
          height={88}
          viewBox="0 0 100 100"
          style={{
            background: "#060a10",
            borderRadius: 6,
            border: "1px solid var(--panel-border)",
          }}
        >
          <line x1={50} y1={5} x2={50} y2={95} stroke="#162235" />
          <line x1={5} y1={50} x2={95} y2={50} stroke="#162235" />
          {scatterSvg.map((p, i) => (
            <circle
              key={i}
              cx={p.x}
              cy={p.y}
              r={i === scatterSvg.length - 1 ? 3 : 1.8}
              fill={i === scatterSvg.length - 1 ? "#22c55e" : "#38bdf8"}
              opacity={i === scatterSvg.length - 1 ? 1 : 0.55}
            />
          ))}
        </svg>
      </div>
    </section>
  );
}
