import type { DataSourceBadge, SatelliteInfo } from "../types";

interface Props {
  satellites: SatelliteInfo[];
  sourceBadge: DataSourceBadge;
}

function snrColor(snr: number | null): string {
  if (snr === null) return "#64748b";
  if (snr >= 38) return "#22c55e";
  if (snr >= 28) return "#38bdf8";
  if (snr >= 18) return "#f59e0b";
  return "#ef4444";
}

export function SkyDome({ satellites, sourceBadge }: Props) {
  const size = 340;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 136;

  // Satellites with valid az/el vs satellites missing az/el (never plotted at fake positions!)
  const plotted = satellites.filter((s) => s.elevation !== null && s.azimuth !== null);
  const unpositioned = satellites.filter((s) => s.elevation === null || s.azimuth === null);

  const project = (el: number, az: number) => {
    const clampedEl = Math.max(0, Math.min(90, el));
    const r = ((90 - clampedEl) / 90) * radius;
    const rad = ((az - 90) * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad),
    };
  };

  return (
    <section className="panel" style={{ alignItems: "center" }}>
      <div className="panel-header" style={{ width: "100%" }}>
        <span className="panel-title">Sky Dome (Polar Az/El)</span>
        <span className="badge badge-muted">{sourceBadge}</span>
      </div>

      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label="GNSS Sky Dome"
      >
        {/* Background */}
        <circle cx={cx} cy={cy} r={radius} fill="#060a10" stroke="#24354f" strokeWidth={1.5} />
        {/* Elevation rings: 30 deg, 60 deg */}
        <circle
          cx={cx}
          cy={cy}
          r={(60 / 90) * radius}
          fill="none"
          stroke="#182438"
          strokeDasharray="3 3"
        />
        <circle
          cx={cx}
          cy={cy}
          r={(30 / 90) * radius}
          fill="none"
          stroke="#182438"
          strokeDasharray="3 3"
        />
        {/* Crosshairs */}
        <line x1={cx - radius} y1={cy} x2={cx + radius} y2={cy} stroke="#162235" />
        <line x1={cx} y1={cy - radius} x2={cx} y2={cy + radius} stroke="#162235" />

        {/* Cardinal labels */}
        <text
          x={cx}
          y={cy - radius - 8}
          textAnchor="middle"
          fill="#94a3b8"
          fontSize="11"
          fontWeight="700"
        >
          N
        </text>
        <text
          x={cx + radius + 11}
          y={cy + 4}
          textAnchor="middle"
          fill="#94a3b8"
          fontSize="11"
          fontWeight="700"
        >
          E
        </text>
        <text
          x={cx}
          y={cy + radius + 16}
          textAnchor="middle"
          fill="#94a3b8"
          fontSize="11"
          fontWeight="700"
        >
          S
        </text>
        <text
          x={cx - radius - 11}
          y={cy + 4}
          textAnchor="middle"
          fill="#94a3b8"
          fontSize="11"
          fontWeight="700"
        >
          W
        </text>

        {/* Elevation labels */}
        <text x={cx + 4} y={cy - (60 / 90) * radius + 11} fill="#475569" fontSize="9">
          30°
        </text>
        <text x={cx + 4} y={cy - (30 / 90) * radius + 11} fill="#475569" fontSize="9">
          60°
        </text>

        {/* Satellites */}
        {plotted.map((sat) => {
          const { x, y } = project(sat.elevation!, sat.azimuth!);
          const color = snrColor(sat.snr);
          const fill = sat.used ? color : "#060a10";

          return (
            <g key={sat.prn}>
              {sat.sbas ? (
                <polygon
                  points={`${x},${y - 8} ${x + 8},${y} ${x},${y + 8} ${x - 8},${y}`}
                  fill={fill}
                  stroke={color}
                  strokeWidth={2}
                />
              ) : (
                <circle cx={x} cy={y} r={7} fill={fill} stroke={color} strokeWidth={2} />
              )}
              <text
                x={x + 10}
                y={y + 3}
                fill="#e2e8f0"
                fontSize="10"
                fontFamily="var(--font-mono)"
                fontWeight="600"
              >
                {sat.prn}
              </text>
            </g>
          );
        })}
      </svg>

      <div style={{ display: "flex", gap: "12px", fontSize: "11px", color: "var(--muted)" }}>
        <span>● Filled = Used in fix</span>
        <span>○ Outline = Visible only</span>
        <span>◇ Diamond = SBAS</span>
      </div>

      {unpositioned.length > 0 && (
        <div style={{ width: "100%", fontSize: "11px", color: "var(--muted)" }}>
          <strong>Tracked without position:</strong>{" "}
          <span className="mono">
            {unpositioned
              .map(
                (s) =>
                  `PRN ${String(s.prn).padStart(2, "0")}${s.snr !== null ? ` (${s.snr} dBHz)` : ""}`,
              )
              .join(", ")}
          </span>
        </div>
      )}
    </section>
  );
}
