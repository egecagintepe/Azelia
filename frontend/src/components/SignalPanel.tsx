import { useEffect, useRef } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import type { DataSourceBadge, SatelliteInfo, SnrSample } from "../types";

interface Props {
  satellites: SatelliteInfo[];
  snrHistory: SnrSample[];
  sourceBadge: DataSourceBadge;
}

function snrColor(snr: number | null): string {
  if (snr === null) return "#334155";
  if (snr >= 38) return "#22c55e";
  if (snr >= 28) return "#38bdf8";
  if (snr >= 18) return "#f59e0b";
  return "#ef4444";
}

export function SignalPanel({ satellites, snrHistory, sourceBadge }: Props) {
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);

  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return;

    const opts: uPlot.Options = {
      width: el.clientWidth || 340,
      height: 130,
      scales: {
        x: { time: true },
        y: { range: [0, 55] },
      },
      axes: [
        {
          stroke: "#8e8e93",
          grid: { stroke: "rgba(128,128,128,0.16)" },
          font: "11px Inter, sans-serif",
        },
        {
          stroke: "#8e8e93",
          grid: { stroke: "rgba(128,128,128,0.16)" },
          font: "11px Inter, sans-serif",
          size: 32,
        },
      ],
      series: [
        {},
        {
          label: "Avg SNR",
          stroke: "#0a84ff",
          width: 2,
        },
        {
          label: "Max SNR",
          stroke: "#30d158",
          width: 1.5,
          dash: [4, 3],
        },
      ],
      legend: { show: false },
    };

    const u = new uPlot(opts, [[], [], []], el);
    plotRef.current = u;

    return () => {
      u.destroy();
      plotRef.current = null;
    };
  }, []);

  useEffect(() => {
    const u = plotRef.current;
    if (!u) return;
    const xs = snrHistory.map((s) => s.ts);
    const avgs = snrHistory.map((s) => s.avg_snr);
    const maxs = snrHistory.map((s) => s.max_snr);
    u.setData([xs, avgs, maxs]);
  }, [snrHistory]);

  return (
    <section className="panel">
      <div className="panel-header">
        <span className="panel-title">Signal (C/N0 dBHz)</span>
        <span className="badge badge-muted">{sourceBadge}</span>
      </div>

      <div className="snr-list">
        {satellites.length === 0 ? (
          <div style={{ color: "var(--muted)", fontSize: "12px" }}>0 satellites in view.</div>
        ) : (
          satellites.map((sat) => {
            const pct = sat.snr !== null ? Math.min(100, Math.max(0, (sat.snr / 55) * 100)) : 0;
            return (
              <div className="snr-row" key={sat.prn}>
                <span>
                  {sat.sbas ? "S" : "G"}
                  {String(sat.prn).padStart(2, "0")} {sat.used ? "●" : "○"}
                </span>
                <div className="snr-track">
                  <div
                    className="snr-fill"
                    style={{ width: `${pct}%`, background: snrColor(sat.snr) }}
                  />
                </div>
                <span style={{ textAlign: "right" }}>
                  {sat.snr !== null ? `${sat.snr.toFixed(0)}` : "n/a"}
                </span>
                <span style={{ color: "var(--muted)", textAlign: "right" }}>
                  {sat.elevation !== null ? `${sat.elevation.toFixed(0)}°` : "—"}
                </span>
              </div>
            );
          })
        )}
      </div>

      <div style={{ borderTop: "1px solid var(--panel-border)", paddingTop: "6px" }}>
        <div style={{ fontSize: "10px", color: "var(--muted)", marginBottom: "4px" }}>
          ROLLING SNR HISTORY (AVG / MAX dBHz)
        </div>
        <div ref={chartContainerRef} style={{ width: "100%", minHeight: "130px" }} />
      </div>
    </section>
  );
}
