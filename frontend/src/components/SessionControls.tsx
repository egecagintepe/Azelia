import { useState } from "react";
import type { DataSourceBadge, SessionSummary } from "../types";

interface Props {
  recording: boolean;
  recordingSessionId: string | null;
  sourceBadge: DataSourceBadge;
  replaySpeed: number;
  replayProgress: number | null;
  sessions: SessionSummary[];
  onStartRecording: () => void;
  onStopRecording: () => void;
  onReplaySession: (nmeaPath: string, speed: number) => void;
  onSetReplaySpeed: (speed: number) => void;
}

export function SessionControls({
  recording,
  recordingSessionId,
  sourceBadge,
  replaySpeed,
  replayProgress,
  sessions,
  onStartRecording,
  onStopRecording,
  onReplaySession,
  onSetReplaySpeed,
}: Props) {
  const [selectedSpeed, setSelectedSpeed] = useState<number>(replaySpeed || 1);
  const activeSpeed = sourceBadge === "REPLAY" ? replaySpeed : selectedSpeed;

  const handleSpeedClick = (spd: number) => {
    setSelectedSpeed(spd);
    if (sourceBadge === "REPLAY") {
      onSetReplaySpeed(spd);
    }
  };

  return (
    <section className="panel">
      <div className="panel-header">
        <span className="panel-title">Sessions & Export</span>
        <div style={{ display: "flex", gap: "6px" }}>
          <a href="/api/export/json?privacy_mode=true" download="skynet_snapshot.json">
            <button type="button">Export JSON</button>
          </a>
          <a href="/api/export/csv" download="skynet_satellites.csv">
            <button type="button">Export CSV</button>
          </a>
        </div>
      </div>

      <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
        {recording ? (
          <button type="button" className="rec-active" onClick={onStopRecording}>
            ■ Stop Recording ({recordingSessionId})
          </button>
        ) : (
          <button type="button" onClick={onStartRecording}>
            ● Start Recording
          </button>
        )}

        <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
          <span style={{ fontSize: "11px", color: "var(--muted)" }}>Speed:</span>
          {[1, 5, 20].map((spd) => (
            <button
              key={spd}
              type="button"
              className={activeSpeed === spd ? "active" : ""}
              onClick={() => handleSpeedClick(spd)}
            >
              {spd}×
            </button>
          ))}
          {sourceBadge === "REPLAY" && replayProgress !== null && (
            <span className="mono" style={{ fontSize: "11px", color: "var(--replay)" }}>
              {(replayProgress * 100).toFixed(0)}%
            </span>
          )}
        </div>
      </div>

      <div
        style={{
          maxHeight: "120px",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: "4px",
        }}
      >
        {sessions.length === 0 ? (
          <div style={{ color: "var(--muted)", fontSize: "12px" }}>No recorded sessions yet.</div>
        ) : (
          sessions.map((s) => (
            <div
              key={s.session_id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                fontSize: "11px",
                padding: "3px 6px",
                background: "#080d16",
                borderRadius: "4px",
              }}
            >
              <span className="mono">
                {s.session_id} ({s.line_count} lines)
              </span>
              <button type="button" onClick={() => onReplaySession(s.nmea_path, activeSpeed)}>
                Replay {activeSpeed}×
              </button>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
