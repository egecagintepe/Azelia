import { SunMoon } from "lucide-react";
import type { ThemeChoice } from "../theme/theme";
import type { PortDescriptor, TelemetrySnapshot } from "../types";
import { Popover, SegmentedControl, SourceBadge, Switch } from "./ui/QuietUI";

interface Props {
  snapshot: TelemetrySnapshot;
  wsConnected: boolean;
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
  state: string,
  wsConnected: boolean,
): {
  text: string;
  tone: "success" | "warning" | "error" | "neutral";
} {
  if (!wsConnected) return { text: "Reconnecting", tone: "warning" };
  if (state === "3D FIX") return { text: "3D fix", tone: "success" };
  if (state === "2D FIX") return { text: "2D fix", tone: "warning" };
  if (state === "NO FIX") return { text: "No fix", tone: "warning" };
  if (state === "DISCONNECTED") return { text: "Disconnected", tone: "error" };
  return { text: "Connected", tone: "neutral" };
}

export function StatusBar({
  snapshot,
  wsConnected,
  ports,
  onSwitchSource,
  onTogglePrivacy,
  theme = "system",
  onThemeChange,
}: Props) {
  const src = sourceLabel(snapshot.source_badge);
  const conn = connLabel(snapshot.connection_state, wsConnected);
  const { stats } = snapshot;

  return (
    <header className="q-toolbar">
      <div className="q-toolbar-group">
        <SourceBadge label={src.text} tone={src.tone} />
        <SourceBadge label={conn.text} tone={conn.tone} />
        <span className="q-toolbar-meta tnum">
          {stats.port || "—"} · {stats.lines_per_s.toFixed(1)} lines/s
        </span>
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

        <select
          className="q-select"
          value=""
          aria-label="Switch data source"
          onChange={(e) => {
            const val = e.target.value;
            if (val === "simulator") onSwitchSource("simulator");
            else if (val === "serial") onSwitchSource("serial");
            else if (val.startsWith("serial:")) onSwitchSource("serial", val.slice(7));
          }}
        >
          <option value="" disabled>
            Switch source…
          </option>
          <option value="serial">Serial (Auto CH340)</option>
          {ports.map((p) => (
            <option key={p.device} value={`serial:${p.device}`}>
              {p.device} {p.is_ch340 ? "(CH340)" : ""}
            </option>
          ))}
          <option value="simulator">Simulator (Simulated)</option>
        </select>
      </div>
    </header>
  );
}
