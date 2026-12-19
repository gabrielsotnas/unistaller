import { useEffect, useMemo, useState } from "react";
import { Check, Search, RefreshCw, X, ArrowUp, ArrowDown, SlidersHorizontal } from "lucide-react";
import { api, type App } from "../api";
import { PageHeader, Loading, Empty } from "../components";
import { useI18n } from "../I18nProvider";
import { locale } from "../i18n";
import { useLoad } from "../hooks";
import { AppIcon } from "./AppIcon";
import UninstallPanel from "./UninstallPanel";
import BatchDialog from "./BatchDialog";
import "./programs.css";
import { applyFilters, facets, emptyFilters, type Filters, type Kind, type SizeF, type DateF } from "../filters";

type Sort = "name" | "size" | "date";

export default function Programs() {
  const { t, lang, fmt } = useI18n();
  const { bytes, date } = fmt;
  const sizeLabel = (s: SizeF) => t(`filter.size.${s}`);
  const dateLabel = (d: DateF) => t(`filter.date.${d}`);
  const { data: apps, error, loading, reload } = useLoad(api.listApps);
  const [icons, setIcons] = useState<Record<string, string>>({});
  const [fl, setFl] = useState<Filters>(emptyFilters);
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setFl((p) => ({ ...p, [k]: v }));
  const [sort, setSort] = useState<Sort>("name");
  const [desc, setDesc] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [batch, setBatch] = useState(false);

  // Icons load after the list, in chunks, so the table shows at once.
  useEffect(() => {
    if (!apps) return;
    let cancelled = false;
    (async () => {
      const ids = apps.map((a) => a.id);
      for (let i = 0; i < ids.length && !cancelled; i += 40) {
        try {
          const got = await api.getIcons(ids.slice(i, i + 40));
          if (!cancelled) setIcons((prev) => ({ ...prev, ...got }));
        } catch { /* icons are optional */ }
      }
    })();
    return () => { cancelled = true; };
  }, [apps]);

  const shown = useMemo(() => {
    // Natural direction: names A→Z, biggest and newest first. `desc` flips it.
    const by: Record<Sort, (a: App, b: App) => number> = {
      name: (a, b) => a.name.localeCompare(b.name, locale(lang)),
      size: (a, b) => (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0),
      date: (a, b) => (b.installDate ?? "").localeCompare(a.installDate ?? ""),
    };
    return applyFilters(apps ?? [], fl).sort((a, b) => (desc ? -1 : 1) * by[sort](a, b));
  }, [apps, fl, sort, desc, lang]);

  const fc = useMemo(() => facets(apps ?? [], fl), [apps, fl]);

  const active = [
    fl.size !== "any" && { label: sizeLabel(fl.size), clear: () => set("size", "any") },
    fl.date !== "any" && { label: dateLabel(fl.date), clear: () => set("date", "any") },
    fl.publisher && { label: fl.publisher, clear: () => set("publisher", "") },
  ].filter(Boolean) as { label: string; clear: () => void }[];
  const anyActive = active.length > 0 || fl.kind !== "all" || fl.q.trim() !== "";
  const clearAll = () => setFl(emptyFilters);
  const sortBy = (k: Sort) => { if (sort === k) setDesc((d) => !d); else { setSort(k); setDesc(false); } };
  const arrow = (k: Sort) => sort === k ? (desc ? <ArrowUp size={12} /> : <ArrowDown size={12} />) : null;

  // Checked programs the current filters hide: the batch button says so, so nothing is removed unseen.
  const hiddenChecked = [...checked].filter((id) => !shown.some((a) => a.id === id)).length;
  const total = (apps ?? []).reduce((s, a) => s + (a.sizeBytes ?? 0), 0);
  const current = apps?.find((a) => a.id === selected) ?? null;
  const toggle = (id: string) => setChecked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="prog">
      <div className="page">
        <PageHeader
          title={t("programs.title")}
          subtitle={t("programs.sub")}
          stats={apps ? [
            { value: apps.length, label: t("programs.installed") },
            { value: bytes(total), label: t("programs.inUse") },
          ] : undefined}
        />
        <div className="tools">
          <label className="search"><Search size={16} /><input placeholder={t("programs.search")} value={fl.q} onChange={(e) => set("q", e.target.value)} /></label>
          {(["all", "win32", "store"] as Kind[]).map((k) => (
            <button key={k} className={`chip ${fl.kind === k ? "on" : ""}`} disabled={fc.kind[k] === 0 && fl.kind !== k} onClick={() => set("kind", k)}>
              {t(`programs.kind.${k}`)} <span className="cnt num">{fc.kind[k]}</span>
            </button>
          ))}
          <button className="btn ghost" title={t("programs.refresh")} onClick={() => reload()}><RefreshCw size={15} /></button>
          <button className="btn primary" disabled={checked.size === 0} onClick={() => setBatch(true)}>
            {checked.size > 0
              ? t("programs.uninstallN", { n: checked.size }) + (hiddenChecked ? " " + t(hiddenChecked > 1 ? "programs.hiddenMany" : "programs.hiddenOne", { n: hiddenChecked }) : "")
              : t("programs.batch")}
          </button>
        </div>

        <div className="filters">
          <SlidersHorizontal size={15} className="f-ico" />
          <select className={`fsel ${fl.size !== "any" ? "on" : ""}`} value={fl.size} onChange={(e) => set("size", e.target.value as SizeF)} aria-label={t("programs.filterSize")}>
            {fc.size.map((o) => <option key={o.value} value={o.value} disabled={o.count === 0 && o.value !== fl.size}>{sizeLabel(o.value as SizeF)} ({o.count})</option>)}
          </select>
          <select className={`fsel ${fl.date !== "any" ? "on" : ""}`} value={fl.date} onChange={(e) => set("date", e.target.value as DateF)} aria-label={t("programs.filterDate")}>
            {fc.date.map((o) => <option key={o.value} value={o.value} disabled={o.count === 0 && o.value !== fl.date}>{dateLabel(o.value as DateF)} ({o.count})</option>)}
          </select>
          <select className={`fsel wide ${fl.publisher ? "on" : ""}`} value={fl.publisher} onChange={(e) => set("publisher", e.target.value)} aria-label={t("programs.filterPublisher")}>
            <option value="">{t("programs.allPublishers")}</option>
            {/* Publishers with nothing under the other filters are left out; the selected one always stays. */}
            {fc.publisher.filter((o) => o.count > 0 || o.value === fl.publisher).map((o) => <option key={o.value} value={o.value}>{o.value} ({o.count})</option>)}
          </select>
          {active.map((f) => (
            <button key={f.label} className="fchip" onClick={f.clear} title={t("programs.removeFilter")}>{f.label}<X size={12} /></button>
          ))}
          {apps && (
            <span className="fcount num">
              {shown.length === apps.length ? t("programs.count", { n: apps.length }) : t("common.ofTotal", { a: shown.length, b: apps.length })}
              {anyActive && <button className="flink" onClick={clearAll}>{t("programs.clearFilters")}</button>}
            </span>
          )}
        </div>

        {loading && !apps && <Loading text={t("programs.reading")} />}
        {error && <Empty title={t("programs.listError")}>{error}</Empty>}
        {apps && (
          <div className="table">
            <div className="thead">
              <span />
              <button className={sort === "name" ? "on" : ""} onClick={() => sortBy("name")}>{t("programs.col.name")} {arrow("name")}</button>
              <span>{t("programs.col.kind")}</span>
              <button className={sort === "date" ? "on" : ""} onClick={() => sortBy("date")}>{t("programs.col.date")} {arrow("date")}</button>
              <button className={`r ${sort === "size" ? "on" : ""}`} onClick={() => sortBy("size")}>{t("programs.col.size")} {arrow("size")}</button>
            </div>
            {shown.length === 0 && <Empty title={t("programs.noMatch")}><button className="btn" onClick={clearAll}>{t("programs.clearFilters")}</button></Empty>}
            {shown.map((a) => (
              <div key={a.id} className={`trow ${selected === a.id ? "sel" : ""}`} onClick={() => setSelected(a.id)}>
                <button className={`cb ${checked.has(a.id) ? "on" : ""}`} onClick={(e) => { e.stopPropagation(); toggle(a.id); }} aria-label={t("programs.check")}>
                  {checked.has(a.id) && <Check size={12} strokeWidth={3} />}
                </button>
                <div className="app">
                  <AppIcon name={a.name} src={icons[a.id]} />
                  <div><div className="nm">{a.name}</div><div className="pub">{a.publisher || " "}</div></div>
                </div>
                <span><span className="tag">{a.kind === "store" ? "Store" : "Win32"}</span></span>
                <span className="num">{date(a.installDate)}</span>
                <span className="r num">{a.sizeBytes ? bytes(a.sizeBytes) : "—"}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      {current && (
        <UninstallPanel app={current} icon={icons[current.id]} onClose={() => setSelected(null)} onFinished={() => { reload(); }} />
      )}
      {batch && apps && (
        <BatchDialog
          apps={apps.filter((a) => checked.has(a.id))}
          onClose={() => { setBatch(false); setChecked(new Set()); reload(); }}
        />
      )}
    </div>
  );
}
