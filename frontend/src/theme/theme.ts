import { useEffect, useState } from "react";

export type ThemeChoice = "system" | "light" | "dark" | "oled";
export type ResolvedTheme = "light" | "dark" | "oled";

export type AccentOption = {
  id: string;
  label: string;
  light: string;
  dark: string;
};

export const ACCENTS: AccentOption[] = [
  { id: "blue", label: "Blue", light: "#007aff", dark: "#0a84ff" },
  { id: "indigo", label: "Indigo", light: "#5856d6", dark: "#5e5ce6" },
  { id: "teal", label: "Teal", light: "#0071a4", dark: "#40c8e0" },
  { id: "green", label: "Green", light: "#248a3d", dark: "#30d158" },
  { id: "orange", label: "Orange", light: "#c93400", dark: "#ff9f0a" },
  { id: "graphite", label: "Graphite", light: "#48484a", dark: "#98989d" },
];

const THEME_KEY = "azelia.theme";
const ACCENT_KEY = "azelia.accent";

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* ignore storage restrictions */
  }
}

export function resolveTheme(choice: ThemeChoice): ResolvedTheme {
  if (choice !== "system") return choice;
  if (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: light)").matches
  ) {
    return "light";
  }
  return "dark";
}

export function applyTheme(choice: ThemeChoice, accentId: string): ResolvedTheme {
  const resolved = resolveTheme(choice);
  const accent = ACCENTS.find((a) => a.id === accentId) ?? ACCENTS[0];
  const color = resolved === "light" ? accent.light : accent.dark;
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.style.setProperty("--accent", color);
  root.style.setProperty("--accent-tint", `${color}24`);
  return resolved;
}

export function useTheme() {
  const [choice, setChoice] = useState<ThemeChoice>(() => {
    const saved = safeGet(THEME_KEY);
    return saved === "light" || saved === "dark" || saved === "oled" || saved === "system"
      ? saved
      : "system";
  });
  const [accent, setAccent] = useState<string>(() => safeGet(ACCENT_KEY) || "blue");
  const [resolved, setResolved] = useState<ResolvedTheme>(() => resolveTheme(choice));

  useEffect(() => {
    setResolved(applyTheme(choice, accent));
    safeSet(THEME_KEY, choice);
    safeSet(ACCENT_KEY, accent);
  }, [choice, accent]);

  useEffect(() => {
    if (choice !== "system" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => setResolved(applyTheme("system", accent));
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [choice, accent]);

  return { choice, setChoice, accent, setAccent, resolved };
}
