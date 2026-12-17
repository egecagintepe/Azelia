import { useState } from "react";
import type { ConsoleLine } from "../types";

interface Props {
  nmeaLines: ConsoleLine[];
  deviceLines: ConsoleLine[];
}

export function RawConsole({ nmeaLines, deviceLines }: Props) {
  const [tab, setTab] = useState<"nmea" | "device">("nmea");
  const [paused, setPaused] = useState(false);
  const [filter, setFilter] = useState("ALL");
  const [frozenNmea, setFrozenNmea] = useState<ConsoleLine[]>([]);
  const [frozenDevice, setFrozenDevice] = useState<ConsoleLine[]>([]);

  const displayedNmea = paused ? frozenNmea : nmeaLines;
  const displayedDevice = paused ? frozenDevice : deviceLines;

  const filteredNmea =
    filter === "ALL"
      ? displayedNmea
      : filter === "ERRORS"
        ? displayedNmea.filter((l) => l.checksum_ok === false || l.kind === "error")
        : displayedNmea.filter((l) => l.sentence_type?.endsWith(filter));

  const togglePause = () => {
    if (!paused) {
      setFrozenNmea(nmeaLines);
      setFrozenDevice(deviceLines);
    }
    setPaused(!paused);
  };

  return (
    <section className="panel">
      <div className="panel-header">
        <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
          <span className="panel-title">Console</span>
          <button
            type="button"
            className={tab === "nmea" ? "active" : ""}
            onClick={() => setTab("nmea")}
          >
            NMEA ({displayedNmea.length})
          </button>
          <button
            type="button"
            className={tab === "device" ? "active" : ""}
            onClick={() => setTab("device")}
          >
            Device [GENESIS] ({displayedDevice.length})
          </button>
        </div>

        <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
          {tab === "nmea" && (
            <select
              aria-label="Sentence filter"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="ALL">All Sentences</option>
              <option value="RMC">RMC</option>
              <option value="GGA">GGA</option>
              <option value="GSA">GSA</option>
              <option value="GSV">GSV</option>
              <option value="VTG">VTG</option>
              <option value="GLL">GLL</option>
              <option value="ERRORS">Checksum / Errors</option>
            </select>
          )}
          <button type="button" className={paused ? "active" : ""} onClick={togglePause}>
            {paused ? "Resume" : "Pause"}
          </button>
        </div>
      </div>

      <div className="console-box">
        {tab === "nmea" ? (
          filteredNmea.length === 0 ? (
            <div style={{ color: "var(--muted)" }}>No NMEA lines matching filter.</div>
          ) : (
            [...filteredNmea].reverse().map((line) => {
              const isErr = line.checksum_ok === false || line.kind === "error";
              return (
                <div key={line.seq} className={`console-line ${isErr ? "console-err" : ""}`}>
                  {isErr ? "[ERR] " : ""}
                  {line.raw}
                </div>
              );
            })
          )
        ) : displayedDevice.length === 0 ? (
          <div style={{ color: "var(--muted)" }}>No [GENESIS] / [SCAN] device lines yet.</div>
        ) : (
          [...displayedDevice].reverse().map((line) => (
            <div key={line.seq} className="console-line console-dev">
              {line.raw}
            </div>
          ))
        )}
      </div>
    </section>
  );
}
