import { useCallback, useEffect, useState } from "react";
import { Gnss, Space, Diagnostics, Settings } from "./components/Pages";
import { EarthView } from "./components/EarthView";
import { empty, type Orbit, utc } from "./orbit";
import { SessionControls } from "./components/SessionControls";
import { StatusBar } from "./components/StatusBar";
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

  const isNonLive = snapshot.source_badge === "SIMULATED" || snapshot.source_badge === "REPLAY";

  const [page, go] = useState("Mission Control");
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
  const paths = [
    "M3 19a9 9 0 0 1 18 0H3Zm9 0 5-8M12 5V2M2 8l2 2m18-2-2 2",
    "M3 11a10 10 0 0 0 10 10L3 11Zm5 5 7-7m-2-5a7 7 0 0 1 7 7M13 1a10 10 0 0 1 10 10M6 19l-2 3h11",
    "M5 12a7 7 0 1 0 14 0 7 7 0 1 0-14 0M5 11C-9 24 23 14 22 6Q22 4 18 5",
    "M3 5h18v14H3zM3 12h18M7 9h2m-2 7h2",
    "M1 12h6l3-9 4 18 3-9h6",
    "M4 7h16M4 17h16M8 4v6m8 4v6",
    "M2 13l9-4V3a1 1 0 0 1 2 0v6l9 4v2l-9-2v6l3 2H8l3-2v-6l-9 2z",
  ];
  return (
    <div className="shell">
      <aside>
        <div className="logo">
          <svg viewBox="0 0 40 40" width="38" fill="none" stroke="currentColor" strokeWidth="2.6">
            <path d="M4 34 20 5l15 29M12 29 27 20" />
            <ellipse
              cx="20"
              cy="24"
              rx="21"
              ry="5"
              transform="rotate(-28 20 24)"
              strokeWidth="1.3"
            />
            <circle cx="33" cy="13" r="3" fill="currentColor" />
          </svg>
          Azelia
        </div>
        <small>OBSERVATORY</small>
        {[
          "Mission Control",
          "GNSS",
          "Space",
          "Blackbox",
          "Diagnostics",
          "Settings",
          "Air Traffic",
        ].map((v, i) => (
          <button
            key={v}
            disabled={i === 6}
            className={page === v ? "current" : ""}
            onClick={() => go(v)}
          >
            <svg
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={paths[i]} />
            </svg>
            <span>
              {v}
              {i === 6 && <small>Coming soon</small>}
            </span>
          </button>
        ))}
        <footer>
          AZ / EL 0.2
          <br />
          Personal observatory
        </footer>
      </aside>
      <main className={page === "Mission Control" ? "earth-main" : ""}>
        {page !== "Mission Control" && (
          <div className="heading">
            <h1>{page}</h1>
            <div className="observer">
              Observer <b>{o.source}</b>{" "}
              {o.observer &&
                [o.observer.lat, o.observer.lon]
                  .map((v) => v.toFixed(s.privacy_mode ? 1 : 5))
                  .join(" / ")}{" "}
            </div>
            <b>{utc(s.time.pc_utc)} UTC</b>
          </div>
        )}
        <StatusBar
          snapshot={s}
          wsConnected={wsConnected}
          ports={ports}
          onSwitchSource={handleSwitchSource}
          onTogglePrivacy={handleTogglePrivacy}
        />
        {isNonLive && (
          <div className="banner">
            {s.source_badge} · Non-live stream{" "}
            <button onClick={() => handleSwitchSource("serial")}>Return to hardware</button>
          </div>
        )}
        {page === "Mission Control" && <EarthView s={s} o={o} />}
        {page === "GNSS" && <Gnss s={s} o={o} sessions={sessions} />}
        {page === "Space" && <Space o={o} />}
        {page === "Diagnostics" && <Diagnostics s={s} o={o} />}
        {page === "Settings" && <Settings o={o} />}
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
  );
}
export default App;
