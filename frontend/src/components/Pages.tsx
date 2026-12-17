import { useState, type ReactNode } from "react";
import { age, angle, delta, id, utc, type Orbit } from "../orbit";
import type { TelemetrySnapshot, SessionSummary } from "../types";
import { FixPanel } from "./FixPanel";
import { TimePanel } from "./TimePanel";
import { SignalPanel } from "./SignalPanel";
import { SkyDome } from "./SkyDome";
import { RawConsole } from "./RawConsole";
import { Globe } from "./Globe";
import { SourceBadge } from "./ui/QuietUI";

type Props = { s: TelemetrySnapshot; o: Orbit };
function badgeInfo(source: string): {
  label: string;
  tone: "success" | "warning" | "info" | "neutral";
} {
  if (source === "LOCAL HARDWARE") return { label: "Local hardware", tone: "success" };
  if (source === "SIMULATED") return { label: "Simulated", tone: "warning" };
  if (source === "REPLAY") return { label: "Replay", tone: "info" };
  if (source === "ORBITAL CALCULATION") return { label: "Orbital calculation", tone: "neutral" };
  if (source === "INTERNET API") return { label: "Internet API", tone: "neutral" };
  return { label: source, tone: "neutral" };
}
export function Card({
  name,
  source,
  children,
}: {
  name: string;
  source: string;
  children: ReactNode;
}) {
  const b = badgeInfo(source);
  return (
    <section className="panel">
      <div className="panel-header">
        <span className="panel-title">{name}</span>
        <SourceBadge label={b.label} tone={b.tone} />
      </div>
      {children}
    </section>
  );
}
const calc = "Orbital calculation";
function Passes({ o, full = false }: { o: Orbit; full?: boolean }) {
  const list = o.passes?.filter((p) => Date.parse(p.rise) > Date.now()) ?? [];
  const next = list[0];
  const secs = next ? Math.floor((Date.parse(next.rise) - Date.now()) / 1000) : 0;
  return (
    <Card name={full ? "ISS passes" : "Next ISS pass"} source={calc}>
      {next ? (
        <>
          <div className="heroValue">
            T−
            {[Math.floor(secs / 3600), Math.floor((secs % 3600) / 60), secs % 60]
              .map((x) => String(x).padStart(2, "0"))
              .join(":")}
          </div>
          {list.slice(0, full ? 5 : 1).map((p) => (
            <div className="pass" key={p.rise}>
              <b>
                {p.rise.slice(5, 10)} · {angle(p.el)}
              </b>
              <p>
                Rise {utc(p.rise)} UTC
                <br />
                Peak {utc(p.peak)} UTC
                <br />
                Set {utc(p.set)} UTC
              </p>
            </div>
          ))}
        </>
      ) : (
        <p>
          {!o.observer
            ? "Set an observer for local pass times."
            : !o.iss
              ? "Waiting for ISS elements."
              : "No upcoming rise within 48 h."}
        </p>
      )}
    </Card>
  );
}
function Health({ s, o }: Props) {
  return (
    <Card name="Link health" source={s.source_badge}>
      <div className="kv-grid">
        {Object.entries({
          "Bytes / s": s.stats.bytes_per_s,
          "Lines / s": s.stats.lines_per_s,
          "Checksum errors": s.stats.checksum_errors,
          Garbled: s.stats.garbled_lines,
          Reconnects: o.reconnects,
          "GPS baud": s.stats.gps_baud ?? "—",
        }).map(([k, v]) => (
          <div className="kv-item" key={k}>
            <span className="kv-label">{k}</span>
            <b>{v}</b>
          </div>
        ))}
      </div>
    </Card>
  );
}
export function Mission({ s, o }: Props) {
  const snr = s.snr_history.at(-1);
  return (
    <div className="mission">
      <SkyDome s={s} o={o} />
      <div className="stack">
        <Card name="Receiver" source={s.source_badge}>
          <div className="heroValue">
            {s.fix.sats_used} <small>/ {s.fix.sats_visible}</small>
          </div>
          <p>Used / in view</p>
          <hr />
          <div className="pair">
            Fix<b>{s.fix.fix_type}</b>
          </div>
          <div className="pair">
            HDOP<b>{s.fix.hdop ?? "—"}</b>
          </div>
          <div className="pair">
            TTFF<b>{s.fix.ttff_s == null ? "—" : s.fix.ttff_s + " s"}</b>
          </div>
        </Card>
        <Card name="Signal" source={s.source_badge}>
          <div className="heroValue">
            {snr?.avg_snr?.toFixed(1) ?? "—"} <small>dBHz</small>
          </div>
          <p>Mean carrier-to-noise</p>
          <div className="bars">
            {s.satellites.map((r) => (
              <div key={r.prn} title={id(r.prn) + " · " + (r.snr ?? "—")}>
                <i style={{ height: (r.snr ?? 0) / 0.6 + "%" }} />
                {r.prn}
              </div>
            ))}
          </div>
          {!s.satellites.length && <p>Awaiting GSV</p>}
        </Card>
      </div>
      <div className="stack">
        <Passes o={o} />
        <TimePanel time={s.time} sourceBadge={s.source_badge} />
        <Health s={s} o={o} />
      </div>
    </div>
  );
}
export function Gnss({ s, o, sessions }: Props & { sessions: SessionSummary[] }) {
  const [prn, pick] = useState(0);
  const replay = s.source_badge === "REPLAY";
  const predicted = replay ? [] : o.gps;
  const keys = [...new Set([...s.satellites, ...predicted].map((x) => x.prn))].sort(
    (a, b) => a - b,
  );
  const selected = keys.includes(prn) ? prn : keys[0];
  return (
    <div className="columns">
      <div className="stack">
        <Card name="Expected vs observed" source={s.source_badge + (replay ? "" : " + " + calc)}>
          {replay ? (
            <p>Current predictions excluded from historical replay.</p>
          ) : (
            !predicted.length && (
              <p>{o.observer ? o.status : "Set a manual observer or wait for stable 3D."}</p>
            )
          )}
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {["PRN", "Pred AZ / EL", "Obs AZ / EL", "Δ AZ / EL", "dBHz", "Received"].map(
                    (v) => (
                      <th key={v}>{v}</th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => {
                  const r = s.satellites.find((x) => x.prn === k),
                    g = predicted.find((x) => x.prn === k);
                  return (
                    <tr key={k} onClick={() => pick(k)}>
                      <td>{id(k)}</td>
                      <td>
                        {angle(g?.az)} / {angle(g?.el)}
                      </td>
                      <td>
                        {angle(r?.azimuth)} / {angle(r?.elevation)}
                      </td>
                      <td>
                        {g?.az != null && g.el != null && r?.azimuth != null && r.elevation != null
                          ? angle(delta(r.azimuth, g.az)) + " / " + angle(r.elevation - g.el)
                          : "—"}
                      </td>
                      <td>{r?.snr ?? "—"}</td>
                      <td>
                        {!o.fresh && !replay
                          ? "Awaiting GSV"
                          : r
                            ? r.used
                              ? "Yes · used"
                              : "Yes"
                            : g?.el != null && g.el > 10
                              ? "No · possibly obstructed"
                              : "No"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <Card name="Signal history" source={s.source_badge}>
          {keys.length ? (
            <>
              <select aria-label="PRN" value={selected} onChange={(e) => pick(+e.target.value)}>
                {keys.map((k) => (
                  <option key={k} value={k}>
                    {id(k)}
                  </option>
                ))}
              </select>
              <Trace values={s.snr_history.map((t) => t.per_prn[selected])} max={60} />
              <p>0–60 dBHz · last {s.snr_history.length} samples</p>
            </>
          ) : (
            <p>Waiting for satellites.</p>
          )}
        </Card>
        <Card name="DOP & fix timeline" source={s.source_badge}>
          {o.history.length ? (
            <>
              <div className="strip">
                {o.history.map((h, i) => (
                  <i
                    key={i}
                    title={h.at + " " + h.fix}
                    style={{
                      background:
                        h.fix === "3D"
                          ? "var(--aqua)"
                          : h.fix === "2D"
                            ? "var(--amber)"
                            : "#47596c",
                    }}
                  />
                ))}
              </div>
              <p>3D mint · 2D amber · no fix grey</p>
              {(["hdop", "vdop", "pdop"] as const).map((k) => (
                <div key={k}>
                  {k.toUpperCase()}
                  <Trace
                    values={o.history.map((r) => r[k])}
                    max={Math.max(5, ...o.history.map((r) => r[k] ?? 0))}
                  />
                </div>
              ))}
            </>
          ) : (
            <p>Waiting for GSV cycles.</p>
          )}
        </Card>
      </div>
      <div className="stack">
        <FixPanel
          fix={s.fix}
          satellites={s.satellites}
          sourceBadge={s.source_badge}
          privacyMode={s.privacy_mode}
        />
        <Card name="Obstruction mask" source="LOCAL HARDWARE">
          {s.source_badge !== "LOCAL HARDWARE" || !Object.keys(o.mask).length ? (
            <p>Needs LOCAL HARDWARE data and predictions above 10°.</p>
          ) : (
            <>
              <div className="mask">
                {Array.from({ length: 192 }, (_, i) => {
                  const x = i % 24,
                    y = 8 - Math.floor(i / 24),
                    cell = o.mask[x + ":" + y];
                  return (
                    <i
                      key={i}
                      title={
                        x * 15 +
                        "° AZ · " +
                        y * 10 +
                        "° EL · " +
                        (cell ? cell.join("/") + " missed" : "unsampled")
                      }
                      style={{
                        background: cell
                          ? "hsl(" + (165 - (155 * cell[0]) / cell[1]) + " 70% 60%)"
                          : "#263447",
                      }}
                    />
                  );
                })}
              </div>
              <p>
                N → E → S → W · 90° to 10°
                <br />
                Mint received · red missed · grey unsampled
              </p>
            </>
          )}
        </Card>
        <Card name="TTFF history" source={s.source_badge}>
          {sessions
            .filter((x) => x.source_badge === s.source_badge && x.ttff != null)
            .map((x) => (
              <p key={x.session_id}>
                {x.started_utc.slice(0, 16)} · {x.ttff} s
              </p>
            ))}
          <p>Current · {s.fix.ttff_s ?? "—"} s</p>
        </Card>
        <SignalPanel
          satellites={s.satellites}
          snrHistory={s.snr_history}
          sourceBadge={s.source_badge}
        />
      </div>
    </div>
  );
}
function Trace({ values, max }: { values: (number | null | undefined)[]; max: number }) {
  return (
    <svg className="trace" viewBox="0 0 480 52" preserveAspectRatio="none">
      {values.map(
        (v, i) =>
          v != null && (
            <line
              key={i}
              x1={((i + 1) * 480) / values.length}
              x2={(i * 480) / values.length}
              y1={51 - (v / max) * 50}
              y2={51 - ((values[i - 1] ?? v) / max) * 50}
              stroke="var(--aqua)"
              strokeWidth="2"
            />
          ),
      )}
    </svg>
  );
}
export function Space({ o }: { o: Orbit }) {
  const xyz = o.iss?.xyz;
  return (
    <div className="columns">
      <Globe o={o} />
      <div className="stack">
        <Card name="ISS · 25544" source={calc}>
          {xyz ? (
            <>
              <div className="heroValue">{(xyz[2] / 1000).toFixed(1)} km</div>
              <p>
                Lat {angle(xyz[1])} · Lon {angle(xyz[0])}
              </p>
              <p>
                AZ {angle(o.iss?.az)} · EL {angle(o.iss?.el)}
              </p>
            </>
          ) : (
            <p>ISS position unavailable</p>
          )}
        </Card>
        <Passes o={o} full />
        <Cache o={o} />
      </div>
    </div>
  );
}
function Cache({ o }: { o: Orbit }) {
  return (
    <Card name="CelesTrak GP" source="Internet API">
      <p>{o.status}</p>
      <p className="tnum">
        Cache age · GPS {age(o.gps_at)} / ISS {age(o.iss_at)}
      </p>
    </Card>
  );
}
export function Diagnostics({ s, o }: Props) {
  return (
    <div className="stack">
      <Health s={s} o={o} />
      <p>
        {badgeInfo(s.source_badge).label} ·{" "}
        {s.privacy_mode ? "Position sentences hidden" : "Raw stream"}
      </p>
      <RawConsole
        key={String(s.privacy_mode) + s.source_badge}
        nmeaLines={
          s.privacy_mode
            ? s.recent_nmea.filter(
                (l) => l.sentence_type?.endsWith("GSV") || l.sentence_type?.endsWith("GSA"),
              )
            : s.recent_nmea
        }
        deviceLines={s.recent_device}
      />
    </div>
  );
}
export function Settings({ o }: { o: Orbit }) {
  const [message, show] = useState("");
  async function save(body: unknown) {
    try {
      const r = await fetch("/api/observer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      show(r.ok ? (body ? "Saved locally" : "Manual location cleared") : "Invalid coordinates");
    } catch {
      show("Save failed");
    }
  }
  return (
    <div className="columns">
      <Card name="Observer position" source={o.source}>
        <p>Three stable 3D fixes take priority. Manual coordinates stay on this device.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget;
            const data = new FormData(f);
            save(Object.fromEntries(["lat", "lon", "height"].map((k) => [k, Number(data.get(k))])));
            f.reset();
          }}
        >
          {["Latitude °", "Longitude °", "WGS84 ellipsoid height · m"].map((l, i) => (
            <label key={l}>
              {l}
              <input
                type="number"
                step="any"
                required
                name={["lat", "lon", "height"][i]}
                min={[-90, -180, -1000][i]}
                max={[90, 180, 100000][i]}
              />
            </label>
          ))}
          <button className="active">Save observer</button>{" "}
          <button type="button" onClick={() => save(null)}>
            Clear manual
          </button>
        </form>
        <p role="status">{message}</p>
      </Card>
      <Cache o={o} />
    </div>
  );
}
