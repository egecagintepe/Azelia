import { useCallback, useEffect, useState } from "react";
import { MotionConfig } from "motion/react";
import {
  Activity,
  Disc,
  Globe,
  Orbit as OrbitIcon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Plane,
  Satellite,
  Settings as SettingsIcon,
} from "lucide-react";
import { Gnss, Space, Diagnostics } from "./components/Pages";
import { EarthView } from "./components/EarthView";
import { DesignGallery } from "./components/DesignGallery";
import { SettingsQuiet } from "./components/SettingsQuiet";
import { useTheme } from "./theme/theme";
import { empty, type Orbit, utc } from "./orbit";
import { SessionControls } from "./components/SessionControls";
import { StatusBar } from "./components/StatusBar";
import { Tooltip } from "./components/ui/QuietUI";
import type { PortDescriptor, SessionSummary, TelemetrySnapshot } from "./types";

const INITIAL_SNAPSHOT: TelemetrySnapshot = {
  source_badge: "LOCAL HARDWARE",
  connection_state: "DISCONNECTED",
  privacy_mode: true,
  recording: false,
  recording_session_id: null,
  replay_speed: 1.0,
  replay_progress: null,
  fix: {
    fix_type: "NO FIX",
    latitude: null,
    longitude: null,
    altitude_m: null,
    speed_knots: null,
    speed_kmh: null,
    course_deg: null,
    hdop: null,
    vdop: null,
    pdop: null,
    sats_used: 0,
    sats_visible: 0,
    ttff_s: null,
    scatter_points: [],
  },
  time: {
    gps_utc: null,
    pc_utc: new Date().toISOString(),
    offset_ms: null,
    leap_second_warning: true,
    caveat: "NMEA arrival time has ~tens of ms USB+serial latency; not a PPS time reference.",
  },
  satellites: [],
  snr_history: [],
  stats: {
    uptime_s: 0,
    lines_per_s: 0,
    bytes_per_s: 0,
    total_lines: 0,
    checksum_errors: 0,
    garbled_lines: 0,
    gps_baud: null,
    port: null,
  },
  recent_nmea: [],
  recent_device: [],
};

export function App() {
  const [snapshot, setSnapshot] = useState<TelemetrySnapshot>(INITIAL_SNAPSHOT);
  const [wsConnected, setWsConnected] = useState(false);
  const [ports, setPorts] = useState<PortDescriptor[]>([]);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);

  const refreshMetadata = useCallback(async () => {
    try {
      const [pRes, sRes] = await Promise.all([fetch("/api/ports"), fetch("/api/sessions")]);
      if (pRes.ok) setPorts((await pRes.json()) as PortDescriptor[]);
      if (sRes.ok) setSessions((await sRes.json()) as SessionSummary[]);
    } catch {
      // Backend might be restarting
    }
  }, []);

  useEffect(() => {
    refreshMetadata();
    const intervalMs = snapshot.recording ? 1500 : 5000;
    const timer = setInterval(refreshMetadata, intervalMs);
    return () => clearInterval(timer);
  }, [refreshMetadata, snapshot.recording]);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | undefined;
    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      ws.onopen = () => setWsConnected(true);
      ws.onmessage = (evt) => {
        try {
          const data = JSON.parse(evt.data as string) as TelemetrySnapshot;
          setSnapshot(data);
        } catch {
          // Ignore malformed frame
        }
      };
      ws.onclose = () => {
        setWsConnected(false);
        if (!cancelled) {
          reconnectTimer = window.setTimeout(connect, 1500);
        }
      };
    };

    connect();
    return () => {
      cancelled = true;
      if (reconnectTimer !== undefined) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  const handleSwitchSource = async (mode: "serial" | "simulator", port?: string) => {
    await fetch("/api/source", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, port }),
    });
  };

  const handleTogglePrivacy = async (enabled: boolean) => {
    await fetch("/api/privacy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }),
    });
  };

  const handleStartRecording = async () => {
    await fetch("/api/recording/start", { method: "POST" });
    refreshMetadata();
  };

  const handleStopRecording = async () => {
    await fetch("/api/recording/stop", { method: "POST" });
    refreshMetadata();
  };

  const handleReplaySession = async (filePath: string, speed: number) => {
    await fetch("/api/source", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "replay", file_path: filePath, speed }),
    });
  };

  const handleSetReplaySpeed = async (speed: number) => {
    await fetch("/api/replay/speed", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ speed }),
    });
  };

  const [page, setPage] = useState(() =>
    typeof window !== "undefined" && window.location.pathname === "/design"
      ? "Design"
      : "Mission Control",
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [appVersion, setAppVersion] = useState<string>("");
  const { choice: theme, setChoice: setTheme, accent, setAccent } = useTheme();
  useEffect(() => {
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { version?: string } | null) => {
        if (d?.version) setAppVersion(d.version);
      })
      .catch(() => {});
  }, []);
  const go = (next: string) => {
    setPage(next);
    if (typeof window !== "undefined") {
      const target = next === "Design" ? "/design" : "/";
      if (window.location.pathname !== target) {
        window.history.pushState(null, "", target);
      }
    }
  };
  useEffect(() => {
    const onPop = () =>
      setPage(window.location.pathname === "/design" ? "Design" : "Mission Control");
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const [o, update] = useState<Orbit>(empty);
  useEffect(() => {
    let dead = false;
    async function refresh() {
      try {
        const r = await fetch("/api/orbit");
        const data = await r.json();
        if (!dead) update(data);
      } catch {
        if (!dead) update(empty);
      }
    }
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => {
      dead = true;
      clearInterval(timer);
    };
  }, []);
  const s = snapshot;
  const showDesign =
    Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) ||
    (typeof window !== "undefined" && window.location.pathname === "/design");
  const navItems = [
    { id: "Mission Control", label: "Mission Control", icon: Globe, disabled: false },
    { id: "GNSS", label: "GNSS", icon: Satellite, disabled: false },
    { id: "Space", label: "Space", icon: OrbitIcon, disabled: false },
    { id: "Blackbox", label: "Blackbox", icon: Disc, disabled: false },
    { id: "Diagnostics", label: "Diagnostics", icon: Activity, disabled: false },
    { id: "Settings", label: "Settings", icon: SettingsIcon, disabled: false },
    ...(showDesign ? [{ id: "Design", label: "Design", icon: Palette, disabled: false }] : []),
    { id: "Air Traffic", label: "Air Traffic", icon: Plane, disabled: true },
  ];
  return (
    <MotionConfig reducedMotion="user">
      <div className={`shell ${sidebarCollapsed ? "shell-collapsed" : ""}`}>
        <aside className={sidebarCollapsed ? "collapsed" : ""}>
          <div className="q-sidebar-head">
            <div className="logo">
              <Globe size={20} strokeWidth={1.75} />
              {!sidebarCollapsed && <span>Azelia</span>}
            </div>
            <Tooltip content={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}>
              <button
                type="button"
                className="q-icon-btn"
                onClick={() => setSidebarCollapsed((v) => !v)}
                aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              >
                {sidebarCollapsed ? (
                  <PanelLeftOpen size={15} strokeWidth={1.75} />
                ) : (
                  <PanelLeftClose size={15} strokeWidth={1.75} />
                )}
              </button>
            </Tooltip>
          </div>
          {!sidebarCollapsed && <small className="q-sidebar-section">Observatory</small>}
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                disabled={item.disabled}
                className={page === item.id ? "current" : ""}
                onClick={() => go(item.id)}
                title={item.label}
              >
                <Icon size={18} strokeWidth={1.75} />
                {!sidebarCollapsed && (
                  <span>
                    {item.label}
                    {item.disabled && <small>Coming soon</small>}
                  </span>
                )}
              </button>
            );
          })}
          {!sidebarCollapsed && (
            <footer>Azelia {appVersion ? `v${appVersion}` : ""} · Personal observatory</footer>
          )}
        </aside>
        <main className={page === "Mission Control" ? "earth-main" : ""}>
          {page !== "Mission Control" && page !== "Settings" && page !== "Design" && (
            <div className="heading">
              <h1>{page}</h1>
              <div className="observer tnum">
                Observer <b>{o.source}</b>{" "}
                {o.observer &&
                  [o.observer.lat, o.observer.lon]
                    .map((v) => v.toFixed(s.privacy_mode ? 1 : 5))
                    .join(" / ")}{" "}
              </div>
              <b className="tnum">{utc(s.time.pc_utc)} UTC</b>
            </div>
          )}
          <StatusBar
            snapshot={s}
            wsConnected={wsConnected}
            hasObserver={Boolean(o.observer)}
            ports={ports}
            onSwitchSource={handleSwitchSource}
            onTogglePrivacy={handleTogglePrivacy}
            theme={theme}
            onThemeChange={setTheme}
          />
          {page === "Mission Control" && <EarthView s={s} o={o} />}
          {page === "GNSS" && <Gnss s={s} o={o} sessions={sessions} />}
          {page === "Space" && <Space o={o} />}
          {page === "Diagnostics" && <Diagnostics s={s} o={o} />}
          {page === "Settings" && (
            <SettingsQuiet
              s={s}
              o={o}
              theme={theme}
              onThemeChange={setTheme}
              accent={accent}
              onAccentChange={setAccent}
              onTogglePrivacy={handleTogglePrivacy}
            />
          )}
          {page === "Design" && (
            <DesignGallery
              theme={theme}
              onThemeChange={setTheme}
              accent={accent}
              onAccentChange={setAccent}
            />
          )}
          {page === "Blackbox" && (
            <SessionControls
              recording={s.recording}
              recordingSessionId={s.recording_session_id}
              sourceBadge={s.source_badge}
              replaySpeed={s.replay_speed}
              replayProgress={s.replay_progress}
              sessions={sessions}
              onStartRecording={handleStartRecording}
              onStopRecording={handleStopRecording}
              onReplaySession={handleReplaySession}
              onSetReplaySpeed={handleSetReplaySpeed}
            />
          )}
        </main>
      </div>
    </MotionConfig>
  );
}
export default App;
