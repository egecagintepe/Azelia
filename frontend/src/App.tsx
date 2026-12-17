import { useCallback, useEffect, useState } from "react";
import { FixPanel } from "./components/FixPanel";
import { RawConsole } from "./components/RawConsole";
import { SessionControls } from "./components/SessionControls";
import { SignalPanel } from "./components/SignalPanel";
import { SkyDome } from "./components/SkyDome";
import { StatusBar } from "./components/StatusBar";
import { TimePanel } from "./components/TimePanel";
import type { PortDescriptor, SessionSummary, TelemetrySnapshot } from "./types";

const INITIAL_SNAPSHOT: TelemetrySnapshot = {
  source_badge: "LOCAL HARDWARE",
  connection_state: "DISCONNECTED",
  privacy_mode: false,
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

  return (
    <div className="app-shell">
      <StatusBar
        snapshot={snapshot}
        wsConnected={wsConnected}
        ports={ports}
        onSwitchSource={handleSwitchSource}
        onTogglePrivacy={handleTogglePrivacy}
      />

      {isNonLive && (
        <div className="nonlive-banner">
          <span>NON-LIVE DATA STREAM ACTIVE — {snapshot.source_badge} (not live GPS hardware)</span>
          <button type="button" onClick={() => handleSwitchSource("serial")}>
            Return to Live Hardware
          </button>
        </div>
      )}

      <main className="mc-grid">
        <div className="col-stack">
          <FixPanel
            fix={snapshot.fix}
            satellites={snapshot.satellites}
            privacyMode={snapshot.privacy_mode}
            sourceBadge={snapshot.source_badge}
          />
          <TimePanel time={snapshot.time} sourceBadge={snapshot.source_badge} />
          <SessionControls
            recording={snapshot.recording}
            recordingSessionId={snapshot.recording_session_id}
            sourceBadge={snapshot.source_badge}
            replaySpeed={snapshot.replay_speed}
            replayProgress={snapshot.replay_progress}
            sessions={sessions}
            onStartRecording={handleStartRecording}
            onStopRecording={handleStopRecording}
            onReplaySession={handleReplaySession}
            onSetReplaySpeed={handleSetReplaySpeed}
          />
        </div>

        <div className="col-stack">
          <SkyDome satellites={snapshot.satellites} sourceBadge={snapshot.source_badge} />
          <RawConsole nmeaLines={snapshot.recent_nmea} deviceLines={snapshot.recent_device} />
        </div>

        <div className="col-stack">
          <SignalPanel
            satellites={snapshot.satellites}
            snrHistory={snapshot.snr_history}
            sourceBadge={snapshot.source_badge}
          />
        </div>
      </main>
    </div>
  );
}
export default App;
