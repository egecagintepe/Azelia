import { useEffect, useRef } from "react";
import type { Orbit } from "../orbit";

// Orthographic projection of geodetic WGS84 points in Earth-fixed coordinates.
export function GridEarth({
  o,
  center,
  move,
  track,
}: {
  o: Orbit;
  center: number[];
  move: (c: number[]) => void;
  track?: number[][];
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drag = useRef<number[]>([]);
  const lon = o.observer?.lon,
    lat = o.observer?.lat,
    iss = o.iss?.xyz;
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const k = Math.PI / 180,
      tilt = center[1] * k;
    const sin = Math.sin(tilt),
      cos = Math.cos(tilt);
    const radius = 390;
    function project(x: number, y: number, h = 0) {
      const d = (x - center[0]) * k,
        p = y * k;
      const e2 = 0.00669437999014;
      const N = 1 / Math.sqrt(1 - e2 * Math.sin(p) ** 2);
      const r = (N + h / 6378137) * Math.cos(p);
      const z = (N * (1 - e2) + h / 6378137) * Math.sin(p);
      const u = r * Math.cos(d);
      return [
        500 + radius * r * Math.sin(d),
        500 - radius * (z * cos - u * sin),
        u * cos + z * sin,
      ];
    }
    ctx.clearRect(0, 0, 1000, 1000);
    const glow = ctx.createRadialGradient(400, 350, 20, 500, 500, 395);
    glow.addColorStop(0, "#204967");
    glow.addColorStop(0.83, "#0b253e");
    glow.addColorStop(0.976, "#144661");
    glow.addColorStop(1, "#55b9da");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(500, 500, radius, 0, 2 * Math.PI);
    ctx.shadowColor = "#228dc088";
    ctx.shadowBlur = 45;
    ctx.fill();
    ctx.shadowBlur = 0;
    function curve(points: number[][], stroke: string, width: number) {
      if (!ctx) return;
      ctx.beginPath();
      let pen = false;
      for (const [x, y] of points) {
        const [a, b, c] = project(x, y);
        if (c >= 0) {
          if (pen) ctx.lineTo(a, b);
          else ctx.moveTo(a, b);
        }
        pen = c >= 0;
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    for (let i = -180; i < 180; i += 10) {
      const line = Array.from({ length: 181 }, (_, n) => [i, n - 90]);
      curve(line, i === 0 ? "#7ccfdb" : "#416883", i % 30 === 0 ? 1.8 : 0.75);
      if (Math.abs(i) < 90)
        curve(
          line.map(([, y]) => [y * 2, i]),
          i === 0 ? "#80e6db" : "#416883",
          i % 30 === 0 ? 1.8 : 0.75,
        );
    }
    if (track) curve(track, "#55e9ce", 4);
    ctx.font = "20px monospace";
    for (let i = -60; i <= 60; i += 30) {
      const [x, y] = project(center[0], i);
      ctx.fillStyle = "#b5d4e2";
      ctx.fillText(i + "°", x + 8, y - 6);
    }
    function marker(x: number, y: number, name: string, color: string, h = 0) {
      if (!ctx) return;
      const [a, b, c] = project(x, y, h);
      if (c < 0 && Math.hypot(a - 500, b - 500) < radius) return;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(a, b, 16, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(a, b, 8, 0, 2 * Math.PI);
      ctx.fill();
      ctx.font = "bold 23px monospace";
      ctx.textAlign = a > 760 ? "right" : "left";
      ctx.fillText(name, a + (a > 760 ? -22 : 22), b + 6);
    }
    if (lon != null && lat != null) marker(lon, lat, "Observer", "#66ffdb");
    if (iss) marker(iss[0], iss[1], "ISS", "#ffcc80", iss[2]);
  }, [lon, lat, iss, center, track]);
  return (
    <canvas
      width={1000}
      height={1000}
      ref={ref}
      aria-label="Drag to rotate the coordinate grid"
      style={{ width: "min(100%,58vh)", touchAction: "none", cursor: "grab" }}
      onPointerDown={(e) => {
        drag.current = [e.clientX, e.clientY, ...center];
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const [x, y, a, b] = drag.current;
        move([a - (e.clientX - x) * 0.4, Math.min(90, Math.max(-90, b + (e.clientY - y) * 0.4))]);
      }}
    />
  );
}
