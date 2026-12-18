import { useEffect, useMemo, useState } from "react";
import { Check, Search, RefreshCw } from "lucide-react";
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

export default function Programs() {
  const { data: apps, error, loading, reload } = useLoad(api.listApps);
  const [icons, setIcons] = useState<Record<string, string>>({});
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("name");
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
      (!term || a.name.toLowerCase().includes(term) || (a.publisher ?? "").toLowerCase().includes(term) || (a.installLocation ?? "").toLowerCase().includes(term)));
    const by: Record<Sort, (a: App, b: App) => number> = {
      name: (a, b) => a.name.localeCompare(b.name, "pt-BR"),
      size: (a, b) => (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0),
      date: (a, b) => (b.installDate ?? "").localeCompare(a.installDate ?? ""),
    };
    return list.sort(by[sort]);
  }, [apps, q, filter, sort]);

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

        {loading && !apps && <Loading text="Lendo os programas instalados…" />}
        {error && <Empty title="Não foi possível listar os programas">{error}</Empty>}
        {apps && (
          <div className="table">
            <div className="thead">
              <span />
              <button className={sort === "name" ? "on" : ""} onClick={() => setSort("name")}>Programa</button>
              <span>Tipo</span>
              <button className={sort === "date" ? "on" : ""} onClick={() => setSort("date")}>Instalado em</button>
              <button className={`r ${sort === "size" ? "on" : ""}`} onClick={() => setSort("size")}>Tamanho</button>
            </div>
            {shown.length === 0 && <Empty title="Nada encontrado" />}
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
