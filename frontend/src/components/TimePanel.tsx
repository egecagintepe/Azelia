import type { DataSourceBadge, GnssTimeInfo } from "../types";

interface Props {
  time: GnssTimeInfo;
  sourceBadge: DataSourceBadge;
}

export function TimePanel({ time, sourceBadge }: Props) {
  return (
    <section className="panel">
      <div className="panel-header">
        <span className="panel-title">Time & Clock Offset</span>
        <span className="badge badge-muted">{sourceBadge}</span>
      </div>

      <div className="kv-grid">
        <div className="kv-item">
          <span className="kv-label">GPS UTC</span>
          <span className="kv-value" style={{ fontSize: "12px" }}>
            {time.gps_utc ?? "n/a"}
          </span>
        </div>
        <div className="kv-item">
          <span className="kv-label">PC UTC</span>
          <span className="kv-value" style={{ fontSize: "12px" }}>
            {time.pc_utc.slice(0, 23)}Z
          </span>
        </div>
        <div className="kv-item">
          <span className="kv-label">Estimated Offset (PC − GPS)</span>
          <span className="kv-value">
            {time.offset_ms !== null ? `${time.offset_ms.toFixed(1)} ms` : "n/a"}
          </span>
        </div>
      </div>

      {time.leap_second_warning && (
        <div className="caveat-box">
          Leap-second warning: GPS UTC may be off by leap seconds until a valid fix + time is
          stable.
        </div>
      )}

      <div style={{ fontSize: "11px", color: "var(--muted)" }}>{time.caveat}</div>
    </section>
  );
}
