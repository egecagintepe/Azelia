import { useState } from "react";
import { Circle, Download, Play, Square } from "lucide-react";
import type { DataSourceBadge, SessionSummary } from "../types";
import { ListGroup, ListRow, SegmentedControl, Slider, SourceBadge } from "./ui/QuietUI";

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
  const [seek, scrub] = useState<number | null>(null);
  const activeSpeed = sourceBadge === "REPLAY" ? replaySpeed : selectedSpeed;

  async function jump(fraction?: number) {
    const val = fraction ?? seek;
    if (val != null) {
      await fetch("/api/replay/seek", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fraction: val }),
      });
    }
    scrub(null);
  }

  const handleSpeedClick = (spd: number) => {
    setSelectedSpeed(spd);
    if (sourceBadge === "REPLAY") {
      onSetReplaySpeed(spd);
    }
  };

  return (
    <div className="q-settings-stack">
      <ListGroup title="Recorder & export">
        <ListRow
          label={recording ? `Recording ${recordingSessionId}` : "Session recorder"}
          detail="Save raw NMEA and parsed state to local recordings/"
          trailing={
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {recording ? (
                <button type="button" className="q-btn rec-active" onClick={onStopRecording}>
                  <Square size={14} strokeWidth={1.75} />
                  <span>Stop</span>
                </button>
              ) : (
                <button type="button" className="q-btn q-btn-primary" onClick={onStartRecording}>
                  <Circle size={14} strokeWidth={1.75} />
                  <span>Record</span>
                </button>
              )}
              <a href="/api/export/json?privacy_mode=true" download="azelia_snapshot.json">
                <button type="button" className="q-btn">
                  <Download size={14} strokeWidth={1.75} />
                  <span>JSON</span>
                </button>
              </a>
              <a href="/api/export/csv" download="azelia_satellites.csv">
                <button type="button" className="q-btn">
                  <Download size={14} strokeWidth={1.75} />
                  <span>CSV</span>
                </button>
              </a>
            </div>
          }
        />
        <ListRow
          label="Replay speed"
          trailing={
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <SegmentedControl
                ariaLabel="Replay speed"
                value={String(activeSpeed)}
                onValueChange={(v) => handleSpeedClick(Number(v))}
                options={[
                  { value: "1", label: "1×" },
                  { value: "5", label: "5×" },
                  { value: "20", label: "20×" },
                ]}
              />
              {sourceBadge === "REPLAY" && replayProgress !== null && (
                <SourceBadge label={`${(replayProgress * 100).toFixed(0)}%`} tone="info" />
              )}
            </div>
          }
        />
        {sourceBadge === "REPLAY" && !recording && (
          <div style={{ padding: "12px 16px" }}>
            <Slider
              ariaLabel="Replay position"
              min={0}
              max={1}
              step={0.005}
              value={[seek ?? replayProgress ?? 0]}
              onValueChange={(v) => {
                scrub(v[0]);
                void jump(v[0]);
              }}
            />
          </div>
        )}
      </ListGroup>

      <ListGroup title="Recorded sessions">
        {sessions.length === 0 ? (
          <ListRow label="No recorded sessions yet" />
        ) : (
          sessions.map((s) => {
            const dur = s.ended_utc
              ? `${Math.round((Date.parse(s.ended_utc) - Date.parse(s.started_utc)) / 1000)} s`
              : "Open";
            return (
              <ListRow
                key={s.session_id}
                label={s.session_id}
                detail={`${dur} · ${s.line_count} lines · Max SV ${s.max_sats ?? "—"} · Fix ${s.fixed == null ? "—" : s.fixed ? "Yes" : "No"} · TTFF ${s.ttff ?? "—"} s`}
                trailing={
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <SourceBadge
                      label={s.source_badge === "LOCAL HARDWARE" ? "Local hardware" : "Simulated"}
                      tone={s.source_badge === "LOCAL HARDWARE" ? "success" : "warning"}
                    />
                    <button
                      type="button"
                      className="q-btn"
                      disabled={!s.ended_utc || recording}
                      onClick={() => onReplaySession(s.nmea_path, activeSpeed)}
                    >
                      <Play size={13} strokeWidth={1.75} />
                      <span>Replay {activeSpeed}×</span>
                    </button>
                  </div>
                }
              />
            );
          })
        )}
      </ListGroup>
    </div>
  );
}
