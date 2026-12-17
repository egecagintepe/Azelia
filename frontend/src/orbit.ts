export type Prediction = {
  prn: number;
  az?: number;
  el?: number;
  km?: number;
  xyz?: number[];
};

export type LeoSat = {
  id: string;
  norad: number;
  name: string;
  category: "iss" | "hubble" | "weather" | "starlink";
  xyz: number[];
  az?: number;
  el?: number;
  km?: number;
};

export type Pass = { rise: string; peak: string; set: string; el: number };

export type Orbit = {
  source: string;
  observer?: { lat: number; lon: number; height: number | null };
  gps: Prediction[];
  leo?: LeoSat[];
  iss?: Partial<Prediction> & { xyz: number[] };
  passes?: Pass[];
  at?: string;
  status: string;
  gps_at?: number;
  iss_at?: number;
  fresh: boolean;
  mask: Record<string, [number, number]>;
  history: {
    at: string;
    fix: string;
    hdop: number | null;
    vdop: number | null;
    pdop: number | null;
  }[];
  reconnects: number;
};

export const empty: Orbit = {
  source: "NONE",
  gps: [],
  leo: [],
  status: "Connecting",
  mask: {},
  history: [],
  fresh: false,
  reconnects: 0,
};

export const angle = (v?: number | null) => (v == null ? "—" : v.toFixed(1) + "°");
export const delta = (a: number, b: number) => ((a - b + 540) % 360) - 180;
export const id = (n: number) =>
  n === -1 ? "ISS" : (n >= 33 ? "S" : "G") + String(n).padStart(2, "0");
export const utc = (s?: string) => (s ? s.slice(11, 19) : "—");
export const age = (n?: number) =>
  n ? Math.max(0, (Date.now() / 1000 - n) / 3600).toFixed(1) + " h" : "—";
