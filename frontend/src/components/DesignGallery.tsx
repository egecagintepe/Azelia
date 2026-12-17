import { useState } from "react";
import { ACCENTS, type ThemeChoice } from "../theme/theme";
import {
  ContextMenu,
  ListGroup,
  ListRow,
  Popover,
  ProgressRing,
  SegmentedControl,
  Sheet,
  Slider,
  SourceBadge,
  Switch,
  Toast,
  Tooltip,
} from "./ui/QuietUI";

export function DesignGallery({
  theme,
  onThemeChange,
  accent,
  onAccentChange,
}: {
  theme: ThemeChoice;
  onThemeChange: (t: ThemeChoice) => void;
  accent: string;
  onAccentChange: (a: string) => void;
}) {
  const [layerMode, setLayerMode] = useState<"leo" | "gps" | "all">("leo");
  const [privacy, setPrivacy] = useState(true);
  const [scrubber, setScrubber] = useState([42]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [toastOpen, setToastOpen] = useState(false);

  return (
    <div className="q-page">
      <header className="q-page-header">
        <h1 className="q-large-title">Design system</h1>
        <p className="q-subtitle">Quiet primitives, typography, and materials across all themes.</p>
      </header>

      <div className="q-gallery-grid">
        <ListGroup title="Appearance">
          <ListRow
            label="Theme"
            detail="System, Light, Dark, or OLED black"
            trailing={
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
            }
          />
          <ListRow
            label="Accent colour"
            detail="Single system accent"
            trailing={
              <div className="q-accent-dots">
                {ACCENTS.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className={`q-accent-dot ${accent === a.id ? "active" : ""}`}
                    style={{ background: theme === "light" ? a.light : a.dark }}
                    onClick={() => onAccentChange(a.id)}
                    aria-label={a.label}
                  />
                ))}
              </div>
            }
          />
        </ListGroup>

        <ListGroup title="Source badges & semantic status">
          <ListRow
            label="Local hardware"
            trailing={<SourceBadge label="Local hardware" tone="success" />}
          />
          <ListRow label="Simulated" trailing={<SourceBadge label="Simulated" tone="warning" />} />
          <ListRow label="Replay" trailing={<SourceBadge label="Replay" tone="info" />} />
          <ListRow
            label="Orbital calculation"
            trailing={<SourceBadge label="Orbital calculation" tone="neutral" />}
          />
          <ListRow label="Disconnected" trailing={<SourceBadge label="No fix" tone="error" />} />
        </ListGroup>

        <ListGroup title="Controls & measurements">
          <ListRow
            label="Privacy mode"
            detail="Round exported and displayed coordinates"
            trailing={
              <Switch checked={privacy} onCheckedChange={setPrivacy} ariaLabel="Privacy mode" />
            }
          />
          <ListRow
            label="Constellation filter"
            trailing={
              <SegmentedControl
                ariaLabel="Constellation filter"
                value={layerMode}
                onValueChange={setLayerMode}
                options={[
                  { value: "leo", label: "LEO" },
                  { value: "gps", label: "GPS" },
                  { value: "all", label: "All" },
                ]}
              />
            }
          />
          <ListRow
            label="Replay scrubber"
            detail={`${scrubber[0]}%`}
            trailing={
              <div style={{ width: 160 }}>
                <Slider value={scrubber} onValueChange={setScrubber} ariaLabel="Replay scrubber" />
              </div>
            }
          />
          <ListRow
            label="Fix acquisition (TTFF)"
            detail="Tabular numerals in Inter"
            trailing={<ProgressRing progress={0.78} label="8.2s" />}
          />
          <ListRow
            label="Observer location"
            detail="51.5, 0.0 · Greenwich"
            chevron
            onClick={() => setToastOpen(true)}
          />
        </ListGroup>

        <ListGroup title="Overlays & menus">
          <ListRow
            label="Glass sheet"
            detail="Translucent modal drawer"
            trailing={
              <Sheet
                open={sheetOpen}
                onOpenChange={setSheetOpen}
                title="Satellite details"
                trigger={
                  <button type="button" className="q-btn">
                    Open sheet
                  </button>
                }
              >
                <p className="q-list-row-detail">
                  ISS (Zarya) · Altitude <span className="tnum">415.0 km</span>
                </p>
              </Sheet>
            }
          />
          <ListRow
            label="Popover & tooltip"
            trailing={
              <div style={{ display: "flex", gap: 8 }}>
                <Tooltip content="Uses local CelesTrak cache">
                  <button type="button" className="q-btn">
                    Hover tooltip
                  </button>
                </Tooltip>
                <Popover
                  trigger={
                    <button type="button" className="q-btn q-btn-primary">
                      Popover
                    </button>
                  }
                >
                  <div style={{ fontSize: 13 }}>CelesTrak GP · Cache age 0.0 h</div>
                </Popover>
              </div>
            }
          />
          <ListRow
            label="Context menu & toast"
            detail="Right-click the button"
            trailing={
              <ContextMenu
                items={[
                  { label: "Focus ISS", onSelect: () => setToastOpen(true) },
                  { label: "Descend to Sky Dome", onSelect: () => setToastOpen(true) },
                ]}
                trigger={
                  <button type="button" className="q-btn" onClick={() => setToastOpen(true)}>
                    Right-click / Toast
                  </button>
                }
              />
            }
          />
        </ListGroup>
      </div>

      <Toast
        open={toastOpen}
        onOpenChange={setToastOpen}
        title="Action triggered"
        description="Quiet UI toast notification"
      />
    </div>
  );
}
