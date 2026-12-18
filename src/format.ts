const nf1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const units = ["B", "KB", "MB", "GB", "TB"];

/** 1932735283 → "1,8 GB" */
export function bytes(n: number | null | undefined): string {
  if (n == null || !isFinite(n)) return "—";
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${i === 0 ? Math.round(v) : nf1.format(v)} ${units[i]}`;
}

/** "20260914" → "14/09/2026"; anything else → "—" */
export function date(yyyymmdd: string | null | undefined): string {
  if (!yyyymmdd || !/^\d{8}$/.test(yyyymmdd)) return "—";
  return `${yyyymmdd.slice(6, 8)}/${yyyymmdd.slice(4, 6)}/${yyyymmdd.slice(0, 4)}`;
}

/** RFC 3339 → "18/12/2026 17:40" */
export function dateTime(iso: string): string {
  const d = new Date(iso);
  return isNaN(+d) ? "—" : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export function percent(n: number): string {
  return `${Math.round(n)}%`;
}
