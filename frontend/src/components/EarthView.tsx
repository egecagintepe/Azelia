import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { angle, utc, type LeoSat, type Orbit } from "../orbit";
import type { TelemetrySnapshot } from "../types";
import { GridEarth } from "./GridEarth";
import { SkyDome } from "./SkyDome";
import { ProgressRing, SegmentedControl, Sheet, SourceBadge, Tooltip } from "./ui/QuietUI";

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    Cesium?: any;
    CESIUM_BASE_URL?: string;
  }
}

type ImageryCfg = { provider: string; token?: string };
type HealthRes = { globe?: boolean; imagery?: ImageryCfg };

type SelectedSat = {
  id: string;
  name: string;
  category: string;
  xyz: number[];
  az?: number;
  el?: number;
  km?: number;
};

let pendingCesium: Promise<{ C: any; imagery: ImageryCfg }> | undefined;
function loadCesium(): Promise<{ C: any; imagery: ImageryCfg }> {
  if (!pendingCesium) {
    pendingCesium = (async () => {
      const response = await fetch("/api/health");
      const health: HealthRes = await response.json();
      if (!health.globe) {
        throw Error("Local Cesium assets missing · rebuild with npm run build");
      }
      const imagery = health.imagery ?? { provider: "offline" };
      window.CESIUM_BASE_URL = "/cesium/";
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = "/cesium/Widgets/widgets.css";
      document.head.append(css);
      const C = await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "/cesium/Cesium.js";
        script.onload = () => resolve(window.Cesium);
        script.onerror = () => reject(Error("Cesium unavailable"));
        document.head.append(script);
      });
      return { C, imagery };
    })();
  }
  return pendingCesium;
}

async function createImageryProvider(C: any, cfg: ImageryCfg): Promise<any> {
  if (cfg.provider === "cesium-ion" && cfg.token) {
    try {
      C.Ion.defaultAccessToken = cfg.token;
      return await C.IonImageryProvider.fromAssetId(2);
    } catch {
      /* fallback to offline */
    }
  }
  if (cfg.provider === "sentinel2") {
    return new C.UrlTemplateImageryProvider({
      url: "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg",
      maximumLevel: 13,
      credit: new C.Credit(
        "Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH (Copernicus Sentinel data)",
      ),
    });
  }
  if (cfg.provider === "nasa-gibs") {
    return new C.WebMapTileServiceImageryProvider({
      url: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg",
      layer: "BlueMarble_ShadedRelief_Bathymetry",
      style: "default",
      format: "image/jpeg",
      tileMatrixSetID: "GoogleMapsCompatible_Level8",
      maximumLevel: 8,
      credit: new C.Credit("NASA Global Imagery Browse Services (GIBS)"),
    });
  }
  return C.TileMapServiceImageryProvider.fromUrl("/cesium/Assets/Textures/NaturalEarthII");
}

function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const CATEGORY_LABEL: Record<string, string> = {
  iss: "Space station",
  hubble: "Space telescope",
  weather: "Weather satellite",
  starlink: "Starlink",
  gps: "GPS satellite",
};

function flyOblique(C: any, viewer: any, lon: number, lat: number, instant = false): void {
  const destination = C.Cartesian3.fromDegrees(lon - 4, Math.max(-65, lat - 12), 2_200_000);
  const orientation = {
    heading: C.Math.toRadians(14),
    pitch: C.Math.toRadians(-40),
    roll: 0,
  };
  if (instant || reducedMotion()) {
    viewer.camera.setView({ destination, orientation });
    viewer.scene.requestRender();
  } else {
    viewer.camera.flyTo({ destination, orientation, duration: 1.1 });
  }
}

export function EarthView({ s, o }: { s: TelemetrySnapshot; o: Orbit }) {
  const host = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);
  const pointsRef = useRef<any>(null);
  const losRef = useRef<any>(null);
  const orbitRef = useRef<any>(null);

  const [viewer, setViewer] = useState<any>();
  const [message, setMessage] = useState("Preparing Earth…");
  const [gridCenter, setGridCenter] = useState([0, 25]);
  const [hidden, setHidden] = useState(typeof document !== "undefined" ? document.hidden : false);

  // Layers
  const [showLeo, setShowLeo] = useState(true);
  const [showStarlink, setShowStarlink] = useState(true);
  const [showGps, setShowGps] = useState(false);
  const [showLos, setShowLos] = useState(true);

  // Drawers & modes
  const [telemetryOpen, setTelemetryOpen] = useState(true);
  const [passOpen, setPassOpen] = useState(true);
  const [descended, setDescended] = useState(false);
  const [cameraMode, setCameraMode] = useState<"oblique" | "global" | "gps" | "iss">("oblique");
  const [selected, setSelected] = useState<SelectedSat | null>(null);
  const [selectedTrack, setSelectedTrack] = useState<number[][]>([]);
  const [onboardDismissed, setOnboardDismissed] = useState(false);
  const [obLat, setObLat] = useState("");
  const [obLon, setObLon] = useState("");
  const [obHeight, setObHeight] = useState("");
  const [obNote, setObNote] = useState("");

  const observerRef = useRef(o.observer);
  observerRef.current = o.observer;
  const initialFlyDone = useRef(false);

  const descendToSkyDome = useCallback(() => {
    const v = viewerRef.current;
    const obs = observerRef.current;
    if (v && !v.isDestroyed() && obs) {
      const C = window.Cesium;
      v.camera.flyTo({
        destination: C.Cartesian3.fromDegrees(obs.lon, obs.lat, (obs.height ?? 0) + 180_000),
        orientation: { heading: 0, pitch: C.Math.toRadians(-75), roll: 0 },
        duration: reducedMotion() ? 0 : 0.9,
        complete: () => setDescended(true),
      });
      if (reducedMotion()) setDescended(true);
    } else {
      setDescended(true);
    }
  }, []);

  const returnToOrbit = useCallback(() => {
    setDescended(false);
    setCameraMode("oblique");
    const v = viewerRef.current;
    const obs = observerRef.current;
    if (v && !v.isDestroyed()) {
      flyOblique(window.Cesium, v, obs?.lon ?? 10, obs?.lat ?? 38);
    }
  }, []);

  // Visibility pause for Intel Iris Xe efficiency
  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // Initialize Cesium Viewer once
  useEffect(() => {
    let dead = false;
    let v: any;
    let handler: any;
    async function start() {
      const { C, imagery } = await loadCesium();
      const provider = await createImageryProvider(C, imagery);
      if (dead || !host.current) return;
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
        useBrowserRecommendedResolution: true,
      });
      if (v.scene.skyAtmosphere) v.scene.skyAtmosphere.show = true;
      v.scene.globe.showGroundAtmosphere = true;
      v.scene.globe.enableLighting = true;
      v.clock.currentTime = C.JulianDate.fromDate(new Date());
      v.scene.globe.tileLoadProgressEvent.addEventListener((queued: number) => {
        if (queued === 0 && !v.isDestroyed()) {
          setTimeout(() => {
            if (!v.isDestroyed()) v.scene.requestRender();
          }, 50);
        }
      });

      pointsRef.current = v.scene.primitives.add(new C.PointPrimitiveCollection());
      losRef.current = v.scene.primitives.add(new C.PolylineCollection());
      orbitRef.current = v.scene.primitives.add(new C.PolylineCollection());

      const obs = observerRef.current;
      flyOblique(C, v, obs?.lon ?? 10, obs?.lat ?? 38, true);
      if (obs) initialFlyDone.current = true;

      handler = new C.ScreenSpaceEventHandler(v.scene.canvas);
      handler.setInputAction((click: { position: any }) => {
        const picked = v.scene.pick(click.position);
        const meta = picked?.primitive?.id ?? picked?.id?.properties;
        if (picked?.primitive?.id?.kind === "observer") {
          descendToSkyDome();
          return;
        }
        if (meta && meta.kind === "sat") {
          setSelected(meta.sat);
        }
      }, C.ScreenSpaceEventType.LEFT_CLICK);

      viewerRef.current = v;
      setViewer(v);
      setMessage("");
      setTimeout(() => !v.isDestroyed() && v.scene.requestRender(), 400);
      setTimeout(() => !v.isDestroyed() && v.scene.requestRender(), 1200);
    }
    start().catch((e) => {
      if (!dead) setMessage(String(e));
    });
    return () => {
      dead = true;
      handler?.destroy();
      viewerRef.current = null;
      v?.destroy();
    };
  }, [descendToSkyDome]);

  // Fly to observer when observer first arrives
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !o.observer || initialFlyDone.current) return;
    initialFlyDone.current = true;
    flyOblique(window.Cesium, viewer, o.observer.lon, o.observer.lat, true);
  }, [viewer, o.observer]);

  // Update satellite PointPrimitives + Observer + Line-of-sight lines
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || hidden) return;
    const C = window.Cesium;
    viewer.clock.currentTime = C.JulianDate.fromDate(o.at ? new Date(o.at) : new Date());

    const pts = pointsRef.current;
    const los = losRef.current;
    if (!pts || !los) return;
    pts.removeAll();
    los.removeAll();

    const obs = o.observer;
    const obsCart = obs ? C.Cartesian3.fromDegrees(obs.lon, obs.lat, obs.height ?? 0) : undefined;

    if (obsCart) {
      pts.add({
        position: obsCart,
        pixelSize: 11,
        color: C.Color.fromCssColorString("#62e7d2"),
        outlineWidth: 2,
        outlineColor: C.Color.BLACK,
        id: { kind: "observer" },
      });
    }

    const addSat = (sat: SelectedSat, color: string, size: number) => {
      const pos = C.Cartesian3.fromDegrees(sat.xyz[0], sat.xyz[1], sat.xyz[2]);
      const isSelected = selected?.id === sat.id;
      pts.add({
        position: pos,
        pixelSize: isSelected ? size + 4 : size,
        color: C.Color.fromCssColorString(color),
        outlineWidth: isSelected ? 2 : 1,
        outlineColor: isSelected ? C.Color.WHITE : C.Color.BLACK,
        id: { kind: "sat", sat },
      });
      if (showLos && obsCart && sat.el != null && sat.el >= 0) {
        los.add({
          positions: [obsCart, pos],
          width: 1,
          material: C.Material.fromType("Color", {
            color: C.Color.fromCssColorString("#5eeedb44"),
          }),
        });
      }
    };

    const leo: LeoSat[] = o.leo ?? [];
    for (const item of leo) {
      if (item.category === "starlink") {
        if (!showStarlink) continue;
        addSat(item, "#94a3b8", 4);
      } else {
        if (!showLeo) continue;
        const color =
          item.category === "iss" ? "#ffcc80" : item.category === "hubble" ? "#7dd3fc" : "#5eeedb";
        addSat(item, color, item.category === "iss" ? 9 : 6);
      }
    }

    if (showGps) {
      for (const g of o.gps) {
        if (!g.xyz) continue;
        addSat(
          {
            id: `G${String(g.prn).padStart(2, "0")}`,
            name: `GPS PRN ${String(g.prn).padStart(2, "0")}`,
            category: "gps",
            xyz: g.xyz,
            az: g.az,
            el: g.el,
            km: g.km,
          },
          "#b6a8ff",
          6,
        );
      }
    }

    viewer.scene.requestRender();
  }, [viewer, o, showLeo, showStarlink, showGps, showLos, selected, hidden]);

  // Fetch selected satellite orbit + ground track
  useEffect(() => {
    if (!selected || hidden) return;
    let cancelled = false;
    async function fetchTrack() {
      try {
        const res = await fetch(`/api/tracks?sat=${encodeURIComponent(selected!.id)}`);
        const data = await res.json();
        if (!cancelled && Array.isArray(data.selected)) {
          setSelectedTrack(data.selected);
        }
      } catch {
        /* keep last track */
      }
    }
    fetchTrack();
    const t = setInterval(fetchTrack, 15000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [selected, hidden]);

  // Render selected satellite orbit + ground track
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !orbitRef.current) return;
    const C = window.Cesium;
    const col = orbitRef.current;
    col.removeAll();
    if (selected && selectedTrack.length >= 2) {
      col.add({
        positions: C.Cartesian3.fromDegreesArrayHeights(
          selectedTrack.flatMap(([x, y, z]) => [x, y, z]),
        ),
        width: 2.5,
        material: C.Material.fromType("Color", {
          color: C.Color.fromCssColorString("#ffcb79"),
        }),
      });
      col.add({
        positions: C.Cartesian3.fromDegreesArrayHeights(
          selectedTrack.flatMap(([x, y]) => [x, y, 2500]),
        ),
        width: 1.5,
        material: C.Material.fromType("Color", {
          color: C.Color.fromCssColorString("#5eeedb88"),
        }),
      });
    }
    viewer.scene.requestRender();
  }, [viewer, selected, selectedTrack]);

  // Keep selected info fresh as o updates
  const activeSelected = useMemo(() => {
    if (!selected) return null;
    const fromLeo = o.leo?.find((x) => x.id === selected.id);
    if (fromLeo) return fromLeo;
    const prnMatch = /^G(\d+)$/.exec(selected.id);
    if (prnMatch) {
      const g = o.gps.find((x) => x.prn === Number(prnMatch[1]));
      if (g?.xyz) {
        return {
          ...selected,
          xyz: g.xyz,
          az: g.az,
          el: g.el,
          km: g.km,
        };
      }
    }
    return selected;
  }, [selected, o]);

  const snr = s.snr_history.at(-1);
  const nextPass = o.passes?.find((p) => Date.parse(p.rise) > Date.now());
  const passSecs = nextPass
    ? Math.max(0, Math.floor((Date.parse(nextPass.rise) - Date.now()) / 1000))
    : 0;

  const flyGlobal = () => {
    setCameraMode("global");
    if (viewer && !viewer.isDestroyed()) {
      const C = window.Cesium;
      viewer.camera.flyTo({
        destination: C.Cartesian3.fromDegrees((o.observer?.lon ?? 20) + 20, 15, 24_000_000),
        duration: reducedMotion() ? 0 : 1.0,
      });
    }
  };

  const zoomToGpsShell = () => {
    setCameraMode("gps");
    setShowGps(true);
    if (viewer && !viewer.isDestroyed()) {
      const C = window.Cesium;
      viewer.camera.flyTo({
        destination: C.Cartesian3.fromDegrees(
          o.observer?.lon ?? 20,
          o.observer?.lat ?? 30,
          65_000_000,
        ),
        duration: reducedMotion() ? 0 : 1.0,
      });
    }
  };

  const selectIss = () => {
    const iss = o.leo?.find((x) => x.id === "25544");
    if (!iss) return;
    setCameraMode("iss");
    setShowLeo(true);
    setSelected(iss);
    if (viewer && !viewer.isDestroyed()) {
      const C = window.Cesium;
      viewer.camera.flyTo({
        destination: C.Cartesian3.fromDegrees(iss.xyz[0], iss.xyz[1], 12_000_000),
        duration: reducedMotion() ? 0 : 1.0,
      });
    }
  };

  const onCameraChange = (mode: "oblique" | "global" | "gps" | "iss") => {
    if (mode === "oblique") returnToOrbit();
    else if (mode === "global") flyGlobal();
    else if (mode === "gps") zoomToGpsShell();
    else if (mode === "iss") selectIss();
  };

  async function saveOnboardObserver() {
    setObNote("");
    const latVal = Number(obLat);
    const lonVal = Number(obLon);
    const heightVal = obHeight.trim() === "" ? 0 : Number(obHeight);
    if (!obLat.trim() || !Number.isFinite(latVal) || latVal < -90 || latVal > 90) {
      setObNote("Latitude must be between -90 and 90.");
      return;
    }
    if (!obLon.trim() || !Number.isFinite(lonVal) || lonVal < -180 || lonVal > 180) {
      setObNote("Longitude must be between -180 and 180.");
      return;
    }
    if (!Number.isFinite(heightVal) || heightVal < -1000 || heightVal > 100000) {
      setObNote("Height must be between -1000 and 100000 m.");
      return;
    }
    const r = await fetch("/api/observer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lat: latVal, lon: lonVal, height: heightVal }),
    });
    if (r.ok) {
      setOnboardDismissed(true);
    } else {
      setObNote("Unable to save observer coordinates.");
    }
  }

  const showOnboarding = !o.observer && o.status !== "Connecting" && !onboardDismissed;

  return (
    <div className="earth-stage">
      <div className="earth-canvas" ref={host} />
      {message && !viewer && (
        <div className="earth-fallback">
          <GridEarth o={o} center={gridCenter} move={setGridCenter} />
          <p>{message}</p>
        </div>
      )}

      {/* Top HUD Bar */}
      <div className="earth-hud-top">
        <div className="earth-pill-group">
          <button className={showLeo ? "active" : ""} onClick={() => setShowLeo((v) => !v)}>
            ISS &amp; LEO
          </button>
          <button
            className={showStarlink ? "active" : ""}
            onClick={() => setShowStarlink((v) => !v)}
          >
            Starlink
          </button>
          <button className={showGps ? "active" : ""} onClick={() => setShowGps((v) => !v)}>
            GPS shell
          </button>
          <button className={showLos ? "active" : ""} onClick={() => setShowLos((v) => !v)}>
            Line of sight
          </button>
        </div>
        <div className="earth-pill-group">
          <SegmentedControl
            ariaLabel="Camera view"
            value={cameraMode}
            onValueChange={onCameraChange}
            options={[
              { value: "oblique", label: "Oblique" },
              { value: "global", label: "Global" },
              { value: "gps", label: "GPS" },
              { value: "iss", label: "ISS" },
            ]}
          />
          <Tooltip
            content={
              !o.observer
                ? "Set an observer location first to descend"
                : descended
                  ? "Return to 3D orbit view"
                  : "Fly down to observer Sky Dome"
            }
          >
            <span>
              <button
                className="accent"
                disabled={!o.observer}
                onClick={descended ? returnToOrbit : descendToSkyDome}
              >
                {descended ? "Return to orbit" : "Descend"}
              </button>
            </span>
          </Tooltip>
        </div>
      </div>

      {/* Collapsible Left Drawer: Telemetry & Signal */}
      <motion.section
        layout
        transition={{ type: "spring", stiffness: 320, damping: 28 }}
        className={`earth-drawer left ${telemetryOpen ? "open" : "closed"}`}
      >
        <button className="drawer-toggle" onClick={() => setTelemetryOpen((v) => !v)}>
          <span>Fix &amp; signal</span>
          <SourceBadge
            label={
              s.source_badge === "LOCAL HARDWARE"
                ? "Local hardware"
                : s.source_badge === "REPLAY"
                  ? "Replay"
                  : "Simulated"
            }
            tone={
              s.source_badge === "LOCAL HARDWARE"
                ? "success"
                : s.source_badge === "REPLAY"
                  ? "info"
                  : "warning"
            }
          />
        </button>
        {telemetryOpen && (
          <div className="drawer-body tnum">
            <div className="pair-ring">
              <ProgressRing
                progress={
                  s.fix.fix_type === "3D"
                    ? 1
                    : s.fix.sats_used / Math.max(4, s.fix.sats_visible || 4)
                }
                complete={s.fix.fix_type === "3D"}
                label={s.fix.fix_type}
              />
              <div className="pair-ring-meta">
                <div>
                  {!o.observer && s.source_badge === "SIMULATED" ? (
                    <b>Simulator idle — no observer</b>
                  ) : (
                    <>
                      Satellites{" "}
                      <b>
                        {s.fix.sats_used} / {s.fix.sats_visible}
                      </b>
                    </>
                  )}
                </div>
                <div>
                  HDOP <b>{s.fix.hdop ?? "—"}</b> · TTFF{" "}
                  <b>{s.fix.ttff_s == null ? "—" : `${s.fix.ttff_s} s`}</b>
                </div>
              </div>
            </div>
            <div className="pair">
              Mean SNR <b>{snr?.avg_snr != null ? `${snr.avg_snr.toFixed(1)} dBHz` : "—"}</b>
            </div>
            <div className="pair">
              Observer{" "}
              <b>
                {o.observer
                  ? `${o.source === "LOCAL HARDWARE" ? "Hardware" : "Manual"} ${[
                      o.observer.lat,
                      o.observer.lon,
                    ]
                      .map((v) => v.toFixed(s.privacy_mode ? 1 : 4))
                      .join(", ")}`
                  : "Not set"}
              </b>
            </div>
          </div>
        )}
      </motion.section>

      {/* Collapsible Right Drawer: Time & Next ISS Pass */}
      <motion.section
        layout
        transition={{ type: "spring", stiffness: 320, damping: 28 }}
        className={`earth-drawer right ${passOpen ? "open" : "closed"}`}
      >
        <button className="drawer-toggle" onClick={() => setPassOpen((v) => !v)}>
          <span>Time &amp; ISS pass</span>
          <SourceBadge label="Orbital calculation" tone="neutral" />
        </button>
        {passOpen && (
          <div className="drawer-body tnum">
            <div className="pair">
              PC UTC <b>{utc(s.time.pc_utc)}</b>
            </div>
            <div className="pair">
              GPS UTC <b>{utc(s.time.gps_utc ?? undefined)}</b>
            </div>
            <div className="pair">
              CelesTrak <b>{o.status}</b>
            </div>
            {nextPass ? (
              <div className="pass-mini">
                <div className="pair">
                  Next ISS{" "}
                  <b>
                    T−
                    {[
                      Math.floor(passSecs / 3600),
                      Math.floor((passSecs % 3600) / 60),
                      passSecs % 60,
                    ]
                      .map((x) => String(x).padStart(2, "0"))
                      .join(":")}
                  </b>
                </div>
                <div className="pair">
                  Peak elevation <b>{angle(nextPass.el)}</b>
                </div>
                <div className="pair">
                  Rise / Set{" "}
                  <b>
                    {utc(nextPass.rise)} – {utc(nextPass.set)}
                  </b>
                </div>
              </div>
            ) : (
              <p className="muted">
                {!o.observer ? "Set observer for ISS passes" : "Waiting for ISS pass…"}
              </p>
            )}
          </div>
        )}
      </motion.section>

      {/* Selected Satellite Info Card */}
      <AnimatePresence>
        {activeSelected && !descended && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 360, damping: 30 }}
            className="sat-info-card tnum"
          >
            <div className="panel-header">
              <span style={{ fontWeight: 600 }}>{activeSelected.name}</span>
              <SourceBadge label="Orbital calculation" tone="neutral" />
              <button className="q-icon-btn" onClick={() => setSelected(null)} aria-label="Close">
                <X size={16} strokeWidth={1.75} />
              </button>
            </div>
            <div className="pair">
              Type <b>{CATEGORY_LABEL[activeSelected.category] ?? activeSelected.category}</b>
            </div>
            <div className="pair">
              Lat / Lon{" "}
              <b>
                {activeSelected.xyz[1].toFixed(2)}° / {activeSelected.xyz[0].toFixed(2)}°
              </b>
            </div>
            <div className="pair">
              Altitude <b>{(activeSelected.xyz[2] / 1000).toFixed(1)} km</b>
            </div>
            {activeSelected.az != null && (
              <div className="pair">
                Az / El{" "}
                <b>
                  {angle(activeSelected.az)} / {angle(activeSelected.el)}
                </b>
              </div>
            )}
            {activeSelected.km != null && (
              <div className="pair">
                Range <b>{activeSelected.km.toFixed(0)} km</b>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* First-run / No-observer Onboarding Sheet */}
      <Sheet
        open={showOnboarding}
        onOpenChange={(open) => {
          if (!open) setOnboardDismissed(true);
        }}
        title="Set your observer location"
      >
        <p className="q-list-row-detail">
          Enter a city-level position (for example, 39.93, 32.86 for Ankara). Coordinates stay on
          this host; privacy mode rounds UI &amp; exports to ~11 km.
        </p>
        <div className="q-observer-form" style={{ padding: "12px 0 0", borderTop: 0 }}>
          <label>
            <span>Latitude</span>
            <input
              className="tnum"
              placeholder="e.g. 39.93"
              value={obLat}
              onChange={(e) => setObLat(e.target.value)}
            />
          </label>
          <label>
            <span>Longitude</span>
            <input
              className="tnum"
              placeholder="e.g. 32.86"
              value={obLon}
              onChange={(e) => setObLon(e.target.value)}
            />
          </label>
          <label>
            <span>Height (m)</span>
            <input
              className="tnum"
              placeholder="e.g. 850 (optional)"
              value={obHeight}
              onChange={(e) => setObHeight(e.target.value)}
            />
          </label>
          <div className="q-form-actions">
            <button type="button" className="q-btn q-btn-primary" onClick={saveOnboardObserver}>
              Save observer
            </button>
            <button type="button" className="q-btn" onClick={() => setOnboardDismissed(true)}>
              Later
            </button>
            {obNote && <span className="q-form-note">{obNote}</span>}
          </div>
        </div>
      </Sheet>

      {/* Descend Mode: Full Sky Dome Overlay */}
      {descended && (
        <div className="skydome-overlay">
          <div className="skydome-overlay-bar">
            <span>
              Observer Sky Dome · <b>{o.source}</b>
            </span>
            <button className="accent" onClick={returnToOrbit}>
              Return to orbit
            </button>
          </div>
          <SkyDome s={s} o={o} />
        </div>
      )}
    </div>
  );
}
