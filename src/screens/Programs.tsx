import { useEffect, useMemo, useState } from "react";
import { Check, Search, RefreshCw, X, ArrowUp, ArrowDown, SlidersHorizontal } from "lucide-react";
import { api, type App } from "../api";
import { bytes, date } from "../format";
import { PageHeader, Loading, Empty } from "../components";
import { useLoad } from "../hooks";
import { AppIcon } from "./AppIcon";
import UninstallPanel from "./UninstallPanel";
import BatchDialog from "./BatchDialog";
import "./programs.css";

type Filter = "all" | "win32" | "store";
type Sort = "name" | "size" | "date";
type SizeF = "any" | "huge" | "big" | "mid" | "small" | "unknown";
type DateF = "any" | "7" | "30" | "365" | "old" | "unknown";

const MB = 1024 * 1024;
const sizeOpts: [SizeF, string][] = [["any", "Qualquer tamanho"], ["huge", "Acima de 1 GB"], ["big", "100 MB a 1 GB"], ["mid", "10 MB a 100 MB"], ["small", "Abaixo de 10 MB"], ["unknown", "Tamanho desconhecido"]];
const dateOpts: [DateF, string][] = [["any", "Qualquer data"], ["7", "Últimos 7 dias"], ["30", "Últimos 30 dias"], ["365", "Últimos 12 meses"], ["old", "Há mais de 1 ano"], ["unknown", "Data desconhecida"]];

function sizeOk(n: number | null | undefined, f: SizeF): boolean {
  if (f === "any") return true;
  if (!n) return f === "unknown";
  return f === "huge" ? n >= 1024 * MB : f === "big" ? n >= 100 * MB && n < 1024 * MB : f === "mid" ? n >= 10 * MB && n < 100 * MB : f === "small" ? n < 10 * MB : false;
}

/** Days since a `yyyymmdd` date, or null. */
function ageDays(d: string | null | undefined): number | null {
  if (!d || !/^\d{8}$/.test(d)) return null;
  const t = new Date(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8)).getTime();
  return isNaN(t) ? null : (Date.now() - t) / 86400000;
}

function dateOk(d: string | null | undefined, f: DateF): boolean {
  if (f === "any") return true;
  const age = ageDays(d);
  if (age == null) return f === "unknown";
  return f === "old" ? age > 365 : f === "unknown" ? false : age <= +f;
}

export default function Programs() {
  const { data: apps, error, loading, reload } = useLoad(api.listApps);
  const [icons, setIcons] = useState<Record<string, string>>({});
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("name");
  const [desc, setDesc] = useState(false);
  const [sizeF, setSizeF] = useState<SizeF>("any");
  const [dateF, setDateF] = useState<DateF>("any");
  const [pub, setPub] = useState("");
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
    const term = q.trim().toLowerCase();
    const list = (apps ?? []).filter((a) =>
      (filter === "all" || a.kind === filter) &&
      sizeOk(a.sizeBytes, sizeF) && dateOk(a.installDate, dateF) &&
      (!pub || (a.publisher || "") === pub) &&
      (!term || a.name.toLowerCase().includes(term) || (a.publisher ?? "").toLowerCase().includes(term) || (a.installLocation ?? "").toLowerCase().includes(term)));
    // Natural direction: names A→Z, biggest and newest first. `desc` flips it.
    const by: Record<Sort, (a: App, b: App) => number> = {
      name: (a, b) => a.name.localeCompare(b.name, "pt-BR"),
      size: (a, b) => (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0),
      date: (a, b) => (b.installDate ?? "").localeCompare(a.installDate ?? ""),
    };
    return list.sort((a, b) => (desc ? -1 : 1) * by[sort](a, b));
  }, [apps, q, filter, sort, desc, sizeF, dateF, pub]);

  const publishers = useMemo(() => {
    const count = new Map<string, number>();
    for (const a of apps ?? []) if (a.publisher) count.set(a.publisher, (count.get(a.publisher) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  }, [apps]);

  const active = [
    sizeF !== "any" && { label: sizeOpts.find((o) => o[0] === sizeF)![1], clear: () => setSizeF("any") },
    dateF !== "any" && { label: dateOpts.find((o) => o[0] === dateF)![1], clear: () => setDateF("any") },
    pub && { label: pub, clear: () => setPub("") },
  ].filter(Boolean) as { label: string; clear: () => void }[];
  const clearAll = () => { setSizeF("any"); setDateF("any"); setPub(""); setFilter("all"); setQ(""); };
  const sortBy = (k: Sort) => { if (sort === k) setDesc((d) => !d); else { setSort(k); setDesc(false); } };
  const arrow = (k: Sort) => sort === k ? (desc ? <ArrowUp size={12} /> : <ArrowDown size={12} />) : null;

  const total = (apps ?? []).reduce((s, a) => s + (a.sizeBytes ?? 0), 0);
  const current = apps?.find((a) => a.id === selected) ?? null;
  const toggle = (id: string) => setChecked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="prog">
      <div className="page">
        <PageHeader
          title="Programas"
          subtitle="Tudo o que está instalado neste PC, com o espaço que ocupa."
          stats={apps ? [
            { value: apps.length, label: "instalados" },
            { value: bytes(total), label: "em uso" },
          ] : undefined}
        />
        <div className="tools">
          <label className="search"><Search size={16} /><input placeholder="Buscar programa, editor ou pasta…" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          {(["all", "win32", "store"] as Filter[]).map((f) => (
            <button key={f} className={`chip ${filter === f ? "on" : ""}`} onClick={() => setFilter(f)}>{{ all: "Todos", win32: "Win32", store: "Store" }[f]}</button>
          ))}
          <button className="btn ghost" title="Atualizar lista" onClick={() => reload()}><RefreshCw size={15} /></button>
          <button className="btn primary" disabled={checked.size === 0} onClick={() => setBatch(true)}>
            {checked.size > 0 ? `Desinstalar ${checked.size}` : "Em lote"}
          </button>
        </div>

        <div className="filters">
          <SlidersHorizontal size={15} className="f-ico" />
          <select className={`fsel ${sizeF !== "any" ? "on" : ""}`} value={sizeF} onChange={(e) => setSizeF(e.target.value as SizeF)} aria-label="Filtrar por tamanho">
            {sizeOpts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select className={`fsel ${dateF !== "any" ? "on" : ""}`} value={dateF} onChange={(e) => setDateF(e.target.value as DateF)} aria-label="Filtrar por data de instalação">
            {dateOpts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select className={`fsel wide ${pub ? "on" : ""}`} value={pub} onChange={(e) => setPub(e.target.value)} aria-label="Filtrar por editor">
            <option value="">Todos os editores</option>
            {publishers.map(([p, n]) => <option key={p} value={p}>{p} ({n})</option>)}
          </select>
          {active.map((f) => (
            <button key={f.label} className="fchip" onClick={f.clear} title="Remover filtro">{f.label}<X size={12} /></button>
          ))}
          {apps && (
            <span className="fcount num">
              {shown.length === apps.length ? `${apps.length} programas` : `${shown.length} de ${apps.length}`}
              {(active.length > 0 || filter !== "all" || q) && <button className="flink" onClick={clearAll}>Limpar filtros</button>}
            </span>
          )}
        </div>

        {loading && !apps && <Loading text="Lendo os programas instalados…" />}
        {error && <Empty title="Não foi possível listar os programas">{error}</Empty>}
        {apps && (
          <div className="table">
            <div className="thead">
              <span />
              <button className={sort === "name" ? "on" : ""} onClick={() => sortBy("name")}>Programa {arrow("name")}</button>
              <span>Tipo</span>
              <button className={sort === "date" ? "on" : ""} onClick={() => sortBy("date")}>Instalado em {arrow("date")}</button>
              <button className={`r ${sort === "size" ? "on" : ""}`} onClick={() => sortBy("size")}>Tamanho {arrow("size")}</button>
            </div>
            {shown.length === 0 && <Empty title="Nenhum programa com esses filtros"><button className="btn" onClick={clearAll}>Limpar filtros</button></Empty>}
            {shown.map((a) => (
              <div key={a.id} className={`trow ${selected === a.id ? "sel" : ""}`} onClick={() => setSelected(a.id)}>
                <button className={`cb ${checked.has(a.id) ? "on" : ""}`} onClick={(e) => { e.stopPropagation(); toggle(a.id); }} aria-label="Marcar">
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
