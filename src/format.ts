import type { Lang } from "./settings";

const LOCALE: Record<Lang, string> = { pt: "pt-BR", en: "en-US" };
const nf1: Record<Lang, Intl.NumberFormat> = {
  pt: new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }),
  en: new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }),
};
const nf0: Record<Lang, Intl.NumberFormat> = { pt: new Intl.NumberFormat("pt-BR"), en: new Intl.NumberFormat("en-US") };
const units = ["B", "KB", "MB", "GB", "TB"];

/** 1932735283 → "1,8 GB" (pt) / "1.8 GB" (en) */
export function bytes(n: number | null | undefined, lang: Lang = "pt"): string {
  if (n == null || !isFinite(n)) return "—";
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${i === 0 ? Math.round(v) : nf1[lang].format(v)} ${units[i]}`;
}

/** 12345 → "12.345" (pt) / "12,345" (en) */
export function num(n: number, lang: Lang = "pt"): string {
  return nf0[lang].format(n);
}

/** "20260914" → "14/09/2026" (pt) / "09/14/2026" (en); anything else → "—" */
export function date(yyyymmdd: string | null | undefined, lang: Lang = "pt"): string {
  if (!yyyymmdd || !/^\d{8}$/.test(yyyymmdd)) return "—";
  const [y, m, d] = [yyyymmdd.slice(0, 4), yyyymmdd.slice(4, 6), yyyymmdd.slice(6, 8)];
  return lang === "en" ? `${m}/${d}/${y}` : `${d}/${m}/${y}`;
}

/** RFC 3339 → "18/12/2026 17:40" */
export function dateTime(iso: string, lang: Lang = "pt"): string {
  const d = new Date(iso);
  return isNaN(+d) ? "—" : d.toLocaleString(LOCALE[lang], { dateStyle: "short", timeStyle: "short" });
}

/** Hour:minute in the language's style. */
export function time(d: Date, lang: Lang = "pt"): string {
  return d.toLocaleTimeString(LOCALE[lang], { hour: "2-digit", minute: "2-digit" });
}

export function shortDate(d: Date, lang: Lang = "pt"): string {
  return d.toLocaleDateString(LOCALE[lang]);
}

export function percent(n: number): string {
  return `${Math.round(n)}%`;
}
