// Preferências do usuário (tema e idioma), salvas no localStorage.
// Ver docs/superpowers/specs/2026-12-18-temas-idioma-design.md

export const THEMES = ["grafite", "claro", "oceano"] as const;
export const LANGS = ["pt", "en"] as const;
export type ThemeId = (typeof THEMES)[number];
export type Lang = (typeof LANGS)[number];
export interface Settings { theme: ThemeId; lang: Lang }

export const DEFAULT_SETTINGS: Settings = { theme: "grafite", lang: "pt" };
const KEY = "unistaller.settings";

const isTheme = (v: unknown): v is ThemeId => typeof v === "string" && (THEMES as readonly string[]).includes(v);
const isLang = (v: unknown): v is Lang => typeof v === "string" && (LANGS as readonly string[]).includes(v);

/** Valida o que veio do armazenamento; cada campo inválido cai no padrão. */
export function parseSettings(raw: string | null): Settings {
  if (!raw) return { ...DEFAULT_SETTINGS };
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return { ...DEFAULT_SETTINGS }; }
  if (!v || typeof v !== "object" || Array.isArray(v)) return { ...DEFAULT_SETTINGS };
  const o = v as Record<string, unknown>;
  return { theme: isTheme(o.theme) ? o.theme : DEFAULT_SETTINGS.theme, lang: isLang(o.lang) ? o.lang : DEFAULT_SETTINGS.lang };
}

function defaultStorage(): Storage | undefined {
  try { return globalThis.localStorage; } catch { return undefined; }
}

export function loadSettings(storage: Pick<Storage, "getItem"> | undefined = defaultStorage()): Settings {
  try { return parseSettings(storage?.getItem(KEY) ?? null); } catch { return { ...DEFAULT_SETTINGS }; }
}

export function saveSettings(s: Settings, storage: Pick<Storage, "setItem"> | undefined = defaultStorage()): void {
  try { storage?.setItem(KEY, JSON.stringify(s)); } catch { /* sem armazenamento: vale só nesta sessão */ }
}

export function applyTheme(theme: ThemeId, root: Pick<HTMLElement, "setAttribute"> = document.documentElement): void {
  root.setAttribute("data-theme", theme);
}
