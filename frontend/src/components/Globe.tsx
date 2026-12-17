import { useEffect, useRef, useState } from "react";
import { GridEarth } from "./GridEarth";
import type { Orbit } from "../orbit";
import { SourceBadge } from "./ui/QuietUI";

// The prebuilt Cesium distribution is loaded only on this page.
/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    Cesium?: any;
    CESIUM_BASE_URL?: string;
  }
}
let pending: Promise<any> | undefined;
function load() {
  if (!pending)
    pending = (async () => {
      const url = "/cesium/Cesium.js";
      const response = await fetch("/api/health");
      if (!(await response.json()).globe)
        throw Error("Local Cesium assets missing · rebuild with npm run build");
      window.CESIUM_BASE_URL = "/cesium/";
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = "/cesium/Widgets/widgets.css";
      document.head.append(css);
      return new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = url;
        script.onload = () => resolve(window.Cesium);
        script.onerror = () => reject(Error("Cesium unavailable"));
        document.head.append(script);
      });
    })();
  return pending;
}
type Paths = { generated?: number; iss?: number[][]; gps?: Record<string, number[][]> };
export function Globe({ o }: { o: Orbit }) {
  const [center, move] = useState([0, 25]);
  const host = useRef<HTMLDivElement>(null),
    [viewer, set] = useState<any>(),
    [gps, toggle] = useState(false),
    [paths, update] = useState<Paths>({}),
    [message, show] = useState("Preparing Earth…");
  useEffect(() => {
    let dead = false,
      v: any;
    async function start() {
      const C = await load();
      const provider = await C.TileMapServiceImageryProvider.fromUrl(
        "/cesium/Assets/Textures/NaturalEarthII",
      );
      if (dead) return;
      v = new C.Viewer(host.current, {
        baseLayer: new C.ImageryLayer(provider),
        baseLayerPicker: false,
        geocoder: false,
        animation: false,
        timeline: false,
        homeButton: false,
        navigationHelpButton: false,
        sceneModePicker: false,
        fullscreenButton: false,
        infoBox: false,
        selectionIndicator: false,
        requestRenderMode: true,
        maximumRenderTimeChange: Infinity,
      });
      v.scene.globe.enableLighting = false;
      v.camera.setView({ destination: C.Cartesian3.fromDegrees(25, 30, 15000000) });
      set(v);
      show("");
    }
    start().catch((e) => {
      if (!dead) show(String(e));
    });
    async function refresh() {
      try {
        const r = await fetch("/api/tracks");
        const data = await r.json();
        if (!dead) update((prev) => (prev.generated === data.generated ? prev : data));
      } catch {
        if (!dead) show("Track update failed");
      }
    }
    refresh();
    const timer = setInterval(refresh, 5000);
    return () => {
      dead = true;
      clearInterval(timer);
      v?.destroy();
    };
  }, []);
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    const C = window.Cesium;
    const lines = viewer.entities;
    function line(rows: number[][], color: string, width: number, ground = false) {
      if (rows.length < 2) return;
      lines.add({
        polyline: {
          positions: C.Cartesian3.fromDegreesArrayHeights(
            rows.flatMap(([x, y, z]) => [x, y, ground ? 2000 : z]),
          ),
          width,
          material: C.Color.fromCssColorString(color),
        },
      });
    }
    if (paths.iss) {
      line(paths.iss, "#ffcb79", 3);
      line(paths.iss, "#5eeedb", 2, true);
    }
    if (gps) Object.values(paths.gps ?? {}).forEach((row) => line(row, "#b6a8ff88", 1));
    viewer.scene.requestRender();
    return () => {
      if (!viewer.isDestroyed()) lines.removeAll();
    };
  }, [paths, viewer, gps]);
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    const C = window.Cesium;
    function marker(name: string, xyz: number[], color: string) {
      const pos = C.Cartesian3.fromDegrees(...xyz);
      const entity = viewer.entities.add({
        position: pos,
        point: {
          pixelSize: 10,
          color: C.Color.fromCssColorString(color),
          outlineWidth: 2,
          outlineColor: C.Color.BLACK,
        },
        label: {
          text: name,
          font: "500 13px Inter, sans-serif",
          pixelOffset: new C.Cartesian2(0, -18),
          style: C.LabelStyle.FILL_AND_OUTLINE,
          outlineWidth: 3,
          outlineColor: C.Color.fromCssColorString("rgba(0, 0, 0, 0.85)"),
          showBackground: false,
        },
      });
      return entity;
    }
    const pins: any[] = [];
    if (o.observer)
      pins.push(
        marker("Observer", [o.observer.lon, o.observer.lat, o.observer.height ?? 0], "#62e7d2"),
      );
    if (o.iss) pins.push(marker("ISS", o.iss.xyz, "#ffcc80"));
    viewer.scene.requestRender();
    return () => {
      if (!viewer.isDestroyed()) pins.forEach((p) => viewer.entities.remove(p));
    };
  }, [o, viewer, paths, gps]);
  function fly(x: number, y: number, height: number) {
    if (!viewer) move([x, y]);
    if (viewer)
      viewer.camera.flyTo({
        destination: window.Cesium.Cartesian3.fromDegrees(x, y, height),
        duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1.2,
      });
  }
  return (
    <section className="panel">
      <div className="panel-header">
        <span className="panel-title">Earth · WGS84</span>
        <SourceBadge label="Orbital calculation" tone="neutral" />
      </div>
      <div className="tools">
        <button disabled={!o.iss} onClick={() => o.iss && fly(o.iss.xyz[0], o.iss.xyz[1], 6000000)}>
          ISS
        </button>
        <button
          disabled={!o.observer}
          onClick={() => o.observer && fly(o.observer.lon, o.observer.lat, 3500000)}
        >
          Observer
        </button>
        <button
          disabled={!viewer || !Object.keys(paths.gps ?? {}).length}
          className={gps ? "active" : ""}
          onClick={() => {
            toggle(!gps);
            fly(25, 30, gps ? 68000000 : 15000000);
          }}
        >
          GPS orbits
        </button>
      </div>
      <div className="globe">
        <div ref={host} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
        {message && !viewer && <GridEarth o={o} center={center} move={move} track={paths.iss} />}
      </div>
      {message && <p>{message} · Drag the WGS84 grid to rotate.</p>}
      <p>Amber · ISS Mint · ground track Violet · GPS</p>
    </section>
  );
}
