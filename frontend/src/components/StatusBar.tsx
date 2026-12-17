import { ChevronDown, SunMoon } from "lucide-react";
import type { ThemeChoice } from "../theme/theme";
import type { PortDescriptor, TelemetrySnapshot } from "../types";
import { DropdownMenu, Popover, SegmentedControl, SourceBadge, Switch } from "./ui/QuietUI";

interface Props {
  snapshot: TelemetrySnapshot;
  wsConnected: boolean;
  hasObserver: boolean;
  ports: PortDescriptor[];
  onSwitchSource: (mode: "serial" | "simulator", port?: string) => void;
  onTogglePrivacy: (privacy: boolean) => void;
  theme?: ThemeChoice;
  onThemeChange?: (t: ThemeChoice) => void;
}

function sourceLabel(badge: string): { text: string; tone: "success" | "warning" | "info" } {
  if (badge === "LOCAL HARDWARE") return { text: "Local hardware", tone: "success" };
  if (badge === "REPLAY") return { text: "Replay", tone: "info" };
  return { text: "Simulated", tone: "warning" };
}

function connLabel(
  snapshot: TelemetrySnapshot,
  wsConnected: boolean,
  hasObserver: boolean,
): {
  text: string;
  tone: "success" | "warning" | "error" | "neutral";
} {
  if (!wsConnected) return { text: "Reconnecting", tone: "warning" };
  if (snapshot.source_badge === "SIMULATED" && !hasObserver) {
    return { text: "Simulator idle — no observer", tone: "warning" };
  }
  const state = snapshot.connection_state;
  if (state === "3D FIX") return { text: "3D fix", tone: "success" };
  if (state === "2D FIX") return { text: "2D fix", tone: "warning" };
  if (state === "NMEA OK / NO FIX") return { text: "No fix", tone: "warning" };
  if (
    state === "CONNECTED / NO DATA" ||
    (snapshot.stats.lines_per_s === 0 && snapshot.stats.uptime_s > 3)
  ) {
    return { text: "Connected · No data", tone: "warning" };
  }
  if (state === "DISCONNECTED") return { text: "Disconnected", tone: "error" };
  return { text: "Connected", tone: "neutral" };
}

export function StatusBar({
  snapshot,
  wsConnected,
  hasObserver,
  ports,
  onSwitchSource,
  onTogglePrivacy,
  theme = "system",
  onThemeChange,
}: Props) {
  const src = sourceLabel(snapshot.source_badge);
  const conn = connLabel(snapshot, wsConnected, hasObserver);
  const { stats } = snapshot;
  const isNonLive = snapshot.source_badge === "SIMULATED" || snapshot.source_badge === "REPLAY";

  const sourceMenuItems = [
    { label: "Serial (Auto CH340)", onSelect: () => onSwitchSource("serial") },
    ...ports.map((p) => ({
      label: p.device,
      detail: p.is_ch340 ? "CH340" : undefined,
      onSelect: () => onSwitchSource("serial", p.device),
    })),
    { label: "Simulator", detail: "Simulated", onSelect: () => onSwitchSource("simulator") },
  ];

  return (
    <header className="q-toolbar">
      <div className="q-toolbar-group">
        <SourceBadge label={src.text} tone={src.tone} />
        <SourceBadge label={conn.text} tone={conn.tone} />
        <span className="q-toolbar-meta tnum">
          {stats.port || "—"} · {stats.lines_per_s.toFixed(1)} lines/s
        </span>
        {isNonLive && (
          <span className="q-toolbar-inline-notice">
            <span>Non-live stream</span>
            <button
              type="button"
              className="q-inline-action"
              onClick={() => onSwitchSource("serial")}
            >
              Return to hardware
            </button>
          </span>
        )}
      </div>

      <div className="q-toolbar-group">
        <label className="q-toolbar-toggle">
          <span>Privacy</span>
          <Switch
            checked={snapshot.privacy_mode}
            onCheckedChange={onTogglePrivacy}
            ariaLabel="Privacy mode"
          />
        </label>

        {onThemeChange && (
          <Popover
            trigger={
              <button type="button" className="q-btn" aria-label="Appearance">
                <SunMoon size={15} strokeWidth={1.75} />
              </button>
            }
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span style={{ fontSize: 12, color: "var(--ink-secondary)", fontWeight: 500 }}>
                Appearance
              </span>
              <SegmentedControl
                ariaLabel="Theme"
                value={theme}
                onValueChange={onThemeChange}
                options={[
                  { value: "system", label: "System" },
                  { value: "light", label: "Light" },
                  { value: "dark", label: "Dark" },
                  { value: "oled", label: "OLED" },
                ]}
              />
            </div>
          </Popover>
        )}

        <DropdownMenu
          items={sourceMenuItems}
          trigger={
            <button type="button" className="q-btn" aria-label="Switch data source">
              <span>Source</span>
              <ChevronDown size={14} strokeWidth={1.75} />
            </button>
          }
        />
      </div>
    </header>
  );
}
