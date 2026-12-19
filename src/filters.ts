// Faceted filters for the Programs list. Each facet's options are counted
// against the apps that pass every *other* active filter, so picking one
// filter narrows what the others can offer (and options with 0 are disabled).
import type { App } from "./api";

export type Kind = "all" | "win32" | "store";
export type SizeF = "any" | "huge" | "big" | "mid" | "small" | "unknown";
export type DateF = "any" | "7" | "30" | "365" | "old" | "unknown";

export interface Filters { q: string; kind: Kind; size: SizeF; date: DateF; publisher: string }
export const emptyFilters: Filters = { q: "", kind: "all", size: "any", date: "any", publisher: "" };

export const sizeLabels: Record<SizeF, string> = {
  any: "Qualquer tamanho", huge: "Acima de 1 GB", big: "100 MB a 1 GB", mid: "10 MB a 100 MB", small: "Abaixo de 10 MB", unknown: "Tamanho desconhecido",
};
export const dateLabels: Record<DateF, string> = {
  any: "Qualquer data", "7": "Últimos 7 dias", "30": "Últimos 30 dias", "365": "Últimos 12 meses", old: "Há mais de 1 ano", unknown: "Data desconhecida",
};

// Display order. Never derive it from Object.keys of the label maps: JS puts
// numeric-looking keys ("7", "30") first, which scrambles the date options.
export const sizeOrder: SizeF[] = ["any", "huge", "big", "mid", "small", "unknown"];
export const dateOrder: DateF[] = ["any", "7", "30", "365", "old", "unknown"];

const MB = 1024 * 1024;
const DAY = 86_400_000;

function sizeOf(n: number | null | undefined): Exclude<SizeF, "any"> {
  if (!n) return "unknown";
  return n >= 1024 * MB ? "huge" : n >= 100 * MB ? "big" : n >= 10 * MB ? "mid" : "small";
}

/** Whole calendar days since a `yyyymmdd` date (0 = today), or null when unknown. */
function ageDays(d: string | null | undefined, now: number): number | null {
  if (!d || !/^\d{8}$/.test(d)) return null;
  const t = new Date(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8)).getTime();
  const n = new Date(now);
  const today = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  return isNaN(t) ? null : Math.round((today - t) / DAY); // round absorbs DST hour shifts
}

function dateOk(a: App, f: DateF, now: number): boolean {
  if (f === "any") return true;
  const age = ageDays(a.installDate, now);
  if (age == null) return f === "unknown";
  return f === "old" ? age > 365 : f !== "unknown" && age <= +f;
}

type Key = keyof Filters;
const tests: Record<Key, (a: App, f: Filters, now: number) => boolean> = {
  q: (a, f) => {
    const t = f.q.trim().toLowerCase();
    return !t || [a.name, a.publisher, a.installLocation].some((s) => (s ?? "").toLowerCase().includes(t));
  },
  kind: (a, f) => f.kind === "all" || a.kind === f.kind,
  size: (a, f) => f.size === "any" || sizeOf(a.sizeBytes) === f.size,
  date: (a, f, now) => dateOk(a, f.date, now),
  publisher: (a, f) => !f.publisher || (a.publisher ?? "") === f.publisher,
};

function passes(a: App, f: Filters, now: number, skip?: Key): boolean {
  return (Object.keys(tests) as Key[]).every((k) => k === skip || tests[k](a, f, now));
}

export function applyFilters(apps: App[], f: Filters, now = Date.now()): App[] {
  return apps.filter((a) => passes(a, f, now));
}

export interface Option { value: string; count: number }
export interface Facets { kind: Record<Kind, number>; size: Option[]; date: Option[]; publisher: Option[] }

export function facets(apps: App[], f: Filters, now = Date.now()): Facets {
  const pool = (skip: Key) => apps.filter((a) => passes(a, f, now, skip));

  const byKind = pool("kind");
  const kind = { all: byKind.length, win32: byKind.filter((a) => a.kind === "win32").length, store: byKind.filter((a) => a.kind === "store").length };

  const bySize = pool("size");
  const size = sizeOrder.map((v) => ({
    value: v, count: v === "any" ? bySize.length : bySize.filter((a) => sizeOf(a.sizeBytes) === v).length,
  }));

  const byDate = pool("date");
  const date = dateOrder.map((v) => ({ value: v, count: byDate.filter((a) => dateOk(a, v, now)).length }));

  // Every publisher is returned, with 0 when the other filters leave it nothing; the UI hides those.
  const byPub = pool("publisher");
  const counts = new Map<string, number>();
  for (const a of apps) if (a.publisher) counts.set(a.publisher, 0);
  for (const a of byPub) if (a.publisher) counts.set(a.publisher, counts.get(a.publisher)! + 1);
  const publisher = [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], "pt-BR")).map(([value, count]) => ({ value, count }));

  return { kind, size, date, publisher };
}
