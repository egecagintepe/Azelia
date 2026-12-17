import { useState } from "react";
import { angle, delta, id, utc, type Orbit } from "../orbit";
import type { TelemetrySnapshot } from "../types";
import { SourceBadge } from "./ui/QuietUI";

const rad = Math.PI / 180;
function xy(az: number, el: number) {
  const r = 220 * (1 - el / 90);
  return [260 + r * Math.sin(az * rad), 260 - r * Math.cos(az * rad)];
}
const grid = (
  <svg viewBox="0 0 520 520" className="reticle" aria-hidden>
    <defs>
      <radialGradient id="atmo">
        <stop stopColor="#102037" />
        <stop offset=".74" stopColor="#0b1a2c" />
        <stop offset=".97" stopColor="#143044" />
        <stop offset="1" stopColor="#1b4858" />
      </radialGradient>
    </defs>
    <circle cx="260" cy="260" r="220" fill="url(#atmo)" stroke="#6ba5bc" />
    {Array.from({ length: 144 }, (_, i) => (
      <line
        key={i}
        x1="260"
        y1="36"
        x2="260"
        y2={i % 6 ? 32 : 26}
        stroke={i % 6 ? "#456075" : "#94abbf"}
        transform={"rotate(" + i * 2.5 + " 260 260)"}
      />
    ))}
    {Array.from({ length: 24 }, (_, i) => {
      const [x, y] = xy(i * 15, 0);
      const [tx, ty] = xy(i * 15, -11);
      return (
        <g key={i}>
          <line
            x1="260"
            y1="260"
            x2={x}
            y2={y}
            stroke={i % 6 ? "#23384d" : "#47667c"}
            strokeDasharray={i % 6 ? "2 4" : ""}
          />
          {i % 2 === 0 && (
            <text
              x={tx}
              y={ty + 4}
              fill={i === 0 ? "#69ffdf" : i % 6 ? "#94aabc" : "#ecfbff"}
              fontSize={i % 6 ? 10 : 15}
              textAnchor="middle"
            >
              {i % 6 ? i * 15 + "°" : "NESW"[i / 6]}
            </text>
          )}
        </g>
      );
    })}
    {[15, 30, 45, 60, 75].map((el) => (
      <g key={el}>
        <circle
          cx="260"
          cy="260"
          r={220 * (1 - el / 90)}
          fill="none"
          stroke={el % 30 ? "#293e55" : "#45657c"}
          strokeDasharray={el % 30 ? "2 4" : ""}
        />
        <text x="266" y={xy(0, el)[1] - 4} fontSize="10" fill="#86a7bf">
          {el}°
        </text>
      </g>
    ))}
    <path d="M250 260h20 M260 250v20" stroke="#89f6eb" />
    <circle cx="260" cy="260" r="5" stroke="#89f6eb" fill="#0e1724" />
  </svg>
);

export function SkyDome({ s, o }: { s: TelemetrySnapshot; o: Orbit }) {
  const [layers, set] = useState([true, true, true]);
  const [selected, select] = useState<number>();
  const [hover, preview] = useState<number>();
  const [tilt, tilting] = useState(false);
  const [probe, measure] = useState<number[]>();
  const obs = layers[0] ? s.satellites : [];
  const ghosts =
    layers[1] && s.source_badge !== "REPLAY"
      ? o.gps.flatMap((p) =>
          p.az != null && p.el != null && p.el >= 0
            ? [{ prn: p.prn, az: p.az, el: p.el, km: p.km ?? 0 }]
            : [],
        )
      : [];
  const points = [
    ...ghosts.map((p) => ({ ...p, ghost: true })),
    ...obs.flatMap((p) =>
      p.azimuth == null || p.elevation == null
        ? []
        : [{ prn: p.prn, az: p.azimuth, el: p.elevation, ghost: false }],
    ),
    ...(layers[2] && o.iss?.el != null && o.iss.el >= 0 && o.iss.az != null
      ? [{ prn: -1, az: o.iss.az, el: o.iss.el, ghost: true }]
      : []),
  ];
  const n = hover ?? selected;
  const a = obs.find((r) => r.prn === n),
    b = n === -1 ? o.iss : ghosts.find((r) => r.prn === n);
  const missing = obs.filter((p) => p.azimuth == null || p.elevation == null);
  return (
    <section className="panel dome">
      <div className="panel-header">
        <span className="panel-title">Sky dome</span>
        <SourceBadge
          label={`${
            s.source_badge === "LOCAL HARDWARE"
              ? "Local hardware"
              : s.source_badge === "REPLAY"
                ? "Replay"
                : "Simulated"
          } · Orbital calculation`}
          tone="neutral"
        />
      </div>
      <div className="tools">
        {["Observed", "Ghost", "ISS"].map((v, i) => (
          <button
            key={v}
            disabled={i === 1 && s.source_badge === "REPLAY"}
            aria-pressed={layers[i]}
            className={layers[i] ? "on layer" + i : ""}
            onClick={() => set(layers.map((x, j) => (i === j ? !x : x)))}
          >
            {v}
          </button>
        ))}
        <button className="tilt" onClick={() => tilting(!tilt)}>
          {tilt ? "Top view" : "Tilt view"}
        </button>
      </div>
      <div className="sky">
        <div
          className={"disc " + (tilt ? "tilted" : "")}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const x = ((e.clientX - rect.left) / rect.width) * 520 - 260,
              y = ((e.clientY - rect.top) / rect.height) * 520 - 260;
            measure([
              (Math.atan2(x, -y) / rad + 360) % 360,
              Math.max(0, 90 - (Math.hypot(x, y) * 90) / 220),
            ]);
            select(undefined);
          }}
        >
          {grid}
          <svg className="reticle" viewBox="0 0 520 520">
            {ghosts.map((g) => {
              const sat = obs.find((r) => r.prn === g.prn);
              if (sat?.azimuth == null || sat.elevation == null) return null;
              return (
                <path
                  key={g.prn}
                  d={"M" + xy(g.az, g.el) + " L" + xy(sat.azimuth, sat.elevation)}
                  stroke="#c4acff"
                  strokeDasharray="3 2"
                />
              );
            })}
            {probe && (
              <path
                d={"M260 260 L" + xy(probe[0], probe[1])}
                stroke="var(--status-warning)"
                strokeDasharray="4 3"
              />
            )}
          </svg>
          {(() => {
            const placed: [number, number][] = [];
            const candidates: [number, number][] = [
              [0, 14],
              [0, -16],
              [22, 0],
              [-22, 0],
              [18, 12],
              [-18, 12],
              [18, -12],
              [-18, -12],
              [0, 26],
            ];
            return points.map((p) => {
              const [x, y] = xy(p.az, p.el);
              const sat = obs.find((r) => r.prn === p.prn);
              const snr = sat?.snr;
              const showLabel = !p.ghost || sat?.azimuth == null || sat.elevation == null;
              let [dx, dy] = [0, 14];
              if (showLabel) {
                for (const [cx, cy] of candidates) {
                  const lx = x + cx;
                  const ly = y + cy;
                  if (
                    !placed.some(([px, py]) => Math.abs(px - lx) < 28 && Math.abs(py - ly) < 14)
                  ) {
                    dx = cx;
                    dy = cy;
                    break;
                  }
                }
                placed.push([x + dx, y + dy]);
              }
              return (
                <button
                  key={String(p.ghost) + p.prn}
                  style={{
                    left: x / 5.2 + "%",
                    top: y / 5.2 + "%",
                    color:
                      p.prn === -1
                        ? "var(--status-warning)"
                        : p.ghost
                          ? "var(--ink-secondary)"
                          : snr == null
                            ? "var(--ink-secondary)"
                            : snr >= 36
                              ? "var(--status-success)"
                              : snr >= 24
                                ? "var(--accent)"
                                : "var(--status-warning)",
                  }}
                  className={
                    "sat " +
                    (p.ghost ? "ghost " : "") +
                    (sat?.used ? "used " : "") +
                    (n === p.prn ? "picked " : "") +
                    (sat?.sbas ? "sbas" : "")
                  }
                  aria-label={id(p.prn) + (p.ghost ? " predicted" : " observed")}
                  onFocus={() => preview(p.prn)}
                  onBlur={() => preview(undefined)}
                  onPointerEnter={() => preview(p.prn)}
                  onPointerLeave={() => preview(undefined)}
                  onClick={() => {
                    select(p.prn);
                    measure(undefined);
                  }}
                >
                  <i />
                  {showLabel && (
                    <b style={{ transform: `translate(${dx}px, ${dy}px)` }}>{id(p.prn)}</b>
                  )}
                </button>
              );
            });
          })()}
        </div>
      </div>
      <div className="readout">
        {n != null && (a || b) ? (
          <>
            <strong>{id(n)}</strong>{" "}
            {a
              ? s.source_badge === "LOCAL HARDWARE"
                ? "Local hardware"
                : s.source_badge === "REPLAY"
                  ? "Replay"
                  : "Simulated"
              : "Orbital calculation"}{" "}
            · Az {angle(a ? a.azimuth : b?.az)} El {angle(a ? a.elevation : b?.el)} ·{" "}
            {a ? (a.snr ?? "—") + " dBHz · " + (a.used ? "Used" : "Visible") : b?.km + " km"} ·{" "}
            {utc(a ? o.history.at(-1)?.at : o.at)} UTC
            {a && b && a.azimuth != null && a.elevation != null && b.az != null && b.el != null && (
              <div>
                Δ AZ {angle(delta(a.azimuth, b.az))} · Δ EL {angle(a.elevation - b.el)}
              </div>
            )}
          </>
        ) : probe ? (
          <>
            Cursor · AZ {angle(probe[0])} EL {angle(probe[1])}
          </>
        ) : points.length ? (
          "Select a satellite for details · Drag to measure"
        ) : (
          "Drag to measure · " + (!o.observer ? "Set an observer in Settings" : o.status)
        )}
      </div>
      <div className="legend">
        ● Used ○ Visible ◇ SBAS <span>◌ Predicted</span>
        {" · "}
        {missing.length ? "No angles · " + missing.map((r) => id(r.prn)).join(" ") : "True north ↑"}
      </div>
    </section>
  );
}
