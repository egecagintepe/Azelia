import { useState } from "react";
import { age, type Orbit } from "../orbit";
import { ACCENTS, type ThemeChoice } from "../theme/theme";
import type { TelemetrySnapshot } from "../types";
import { ListGroup, ListRow, SegmentedControl, SourceBadge, Switch } from "./ui/QuietUI";

export function SettingsQuiet({
  s,
  o,
  theme,
  onThemeChange,
  accent,
  onAccentChange,
  onTogglePrivacy,
}: {
  s: TelemetrySnapshot;
  o: Orbit;
  theme: ThemeChoice;
  onThemeChange: (t: ThemeChoice) => void;
  accent: string;
  onAccentChange: (a: string) => void;
  onTogglePrivacy: (p: boolean) => void;
}) {
  const [lat, setLat] = useState(o.observer?.lat != null ? String(o.observer.lat) : "");
  const [lon, setLon] = useState(o.observer?.lon != null ? String(o.observer.lon) : "");
  const [height, setHeight] = useState(o.observer?.height != null ? String(o.observer.height) : "");
  const [note, setNote] = useState("");

  async function save(clear = false) {
    setNote("");
    let body: { lat: number; lon: number; height: number } | null = null;
    if (!clear) {
      const latVal = Number(lat);
      const lonVal = Number(lon);
      const heightVal = height.trim() === "" ? 0 : Number(height);
      if (!lat.trim() || !Number.isFinite(latVal) || latVal < -90 || latVal > 90) {
        setNote("Latitude must be between -90 and 90.");
        return;
      }
      if (!lon.trim() || !Number.isFinite(lonVal) || lonVal < -180 || lonVal > 180) {
        setNote("Longitude must be between -180 and 180.");
        return;
      }
      if (!Number.isFinite(heightVal) || heightVal < -1000 || heightVal > 100000) {
        setNote("Height must be between -1000 and 100000 m.");
        return;
      }
      body = { lat: latVal, lon: lonVal, height: heightVal };
    }
    const r = await fetch("/api/observer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (r.ok && clear) {
      setLat("");
      setLon("");
      setHeight("");
    }
    setNote(
      r.ok
        ? clear
          ? "Manual position cleared"
          : "Observer position saved"
        : "Invalid coordinates",
    );
  }

  return (
    <div className="q-page">
      <header className="q-page-header">
        <h1 className="q-large-title">Settings</h1>
        <p className="q-subtitle">Appearance, privacy defaults, and local observer position.</p>
      </header>

      <div className="q-settings-stack">
        <ListGroup title="Appearance">
          <ListRow
            label="Theme"
            detail="Space remains dark in every mode"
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

        <ListGroup title="Privacy">
          <ListRow
            label="Privacy mode"
            detail="Round coordinates to 1 decimal place (~11 km) in UI & exports"
            trailing={
              <Switch
                checked={s.privacy_mode}
                onCheckedChange={onTogglePrivacy}
                ariaLabel="Privacy mode"
              />
            }
          />
        </ListGroup>

        <ListGroup title="Manual observer">
          <ListRow
            label="Active source"
            detail="Hardware 3D fix overrides manual coordinates automatically"
            trailing={
              <SourceBadge
                label={
                  o.source === "LOCAL HARDWARE"
                    ? "Local hardware"
                    : o.source === "MANUAL"
                      ? "Manual"
                      : "None"
                }
                tone={o.source === "LOCAL HARDWARE" ? "success" : "neutral"}
              />
            }
          />
          <div className="q-observer-form">
            <label>
              <span>Latitude</span>
              <input
                className="tnum"
                placeholder="e.g. 39.93"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
              />
            </label>
            <label>
              <span>Longitude</span>
              <input
                className="tnum"
                placeholder="e.g. 32.86"
                value={lon}
                onChange={(e) => setLon(e.target.value)}
              />
            </label>
            <label>
              <span>Height (m)</span>
              <input
                className="tnum"
                placeholder="e.g. 850 (optional)"
                value={height}
                onChange={(e) => setHeight(e.target.value)}
              />
            </label>
            <div className="q-form-actions">
              <button type="button" className="q-btn q-btn-primary" onClick={() => save(false)}>
                Save observer
              </button>
              <button type="button" className="q-btn" onClick={() => save(true)}>
                Clear
              </button>
              {note && <span className="q-form-note">{note}</span>}
            </div>
          </div>
        </ListGroup>

        <ListGroup title="Orbital cache">
          <ListRow
            label="CelesTrak GP"
            detail="Refreshed at most once every 6 hours per group"
            trailing={<SourceBadge label={o.status} tone="neutral" />}
          />
          <ListRow
            label="Cache age"
            trailing={
              <span className="tnum">
                GPS {age(o.gps_at)} · ISS {age(o.iss_at)}
              </span>
            }
          />
        </ListGroup>
      </div>
    </div>
  );
}
