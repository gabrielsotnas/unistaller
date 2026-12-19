import { useEffect, useMemo, useRef, useState } from "react";
import { FolderOpen, Copy, Search, Power, AlertTriangle, ShieldAlert, RefreshCw, MoreHorizontal } from "lucide-react";
import { openUrl, revealItemInDir } from "@tauri-apps/plugin-opener";
import { api, type StartupItem } from "../api";
import { PageHeader, Empty, Loading } from "../components";
import { useI18n, type I18n } from "../I18nProvider";

type Tab = "all" | "registry" | "folder";

/** Screen-only styles, from design/telas/inicializacao.html. */
const css = `
.st-tools{display:flex;gap:10px;align-items:center}
.st-tabs{display:flex;gap:2px;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:3px}
.st-tab{padding:5px 11px;border-radius:6px;font-size:13px;color:var(--muted);background:none;border:0;white-space:nowrap}
.st-tab.on{background:var(--accent-soft);color:var(--accent);font-weight:600}
.st-tab .n{font-size:11px;color:var(--faint);margin-left:4px}
.st-tab.on .n{color:var(--accent)}
.st-search{flex:1;display:flex;align-items:center;gap:8px;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:7px 12px;color:var(--faint);min-width:0}
.st-search input{flex:1;background:none;border:0;outline:none;font-size:13px;min-width:0}
.st-table{width:100%;border-collapse:separate;border-spacing:0;background:var(--surface);border:1px solid var(--line);border-radius:12px;overflow:hidden}
.st-table th{text-align:left;font-weight:500;font-size:11.5px;color:var(--faint);padding:8px 14px;border-bottom:1px solid var(--line);text-transform:uppercase;letter-spacing:.04em}
.st-table td{padding:7px 14px;border-bottom:1px solid var(--line);font-size:13.5px;vertical-align:middle}
.st-table tr:last-child td{border-bottom:0}
.st-table tr.sel td{background:var(--accent-soft)}
.st-table tr.sel td:first-child{box-shadow:inset 3px 0 var(--accent)}
.st-table tr.off .st-name,.st-table tr.off .st-ico{opacity:.5}
.st-app{display:flex;align-items:center;gap:12px;min-width:0}
.st-ico{width:28px;height:28px;border-radius:8px;display:grid;place-items:center;font-weight:700;font-size:12px;color:#fff;flex:none}
.st-cmd{font-family:var(--mono);font-size:11px;color:var(--faint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:420px}
.st-src{font-size:12px;color:var(--muted);white-space:nowrap}
.st-src code{font-family:var(--mono);font-size:11px;color:var(--faint);margin-left:4px}
.st-pill{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;padding:2px 10px;border-radius:12px;white-space:nowrap;background:var(--warn-soft);color:var(--warn);margin-left:8px}
.st-tg{display:inline-flex;align-items:center;gap:8px;font-size:12px;color:var(--muted);background:none;border:0;padding:0}
.st-tg:disabled{cursor:default;opacity:.6}
.st-sw{width:38px;height:20px;border-radius:10px;border:1.5px solid var(--faint);position:relative;flex:none;transition:background .15s}
.st-sw::after{content:"";position:absolute;top:3px;left:3px;width:11px;height:11px;border-radius:50%;background:var(--muted);transition:left .15s}
.st-sw.on{background:var(--accent);border-color:var(--accent)}
.st-sw.on::after{left:21px;background:var(--on-accent)}
.st-more{color:var(--faint);background:none;border:0;border-radius:6px;padding:2px 4px;display:grid;place-items:center}
.st-more:hover,tr.sel .st-more{color:var(--text);background:var(--surface-2)}
.st-menu{position:fixed;width:272px;background:var(--menu-bg);backdrop-filter:blur(30px) saturate(140%);border:1px solid var(--line-strong);border-radius:8px;padding:5px;box-shadow:0 16px 40px var(--shadow),0 2px 6px var(--shadow);z-index:20}
.st-mhead{padding:6px 10px;font-size:11px;color:var(--faint);font-family:var(--mono);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.st-mi{display:flex;align-items:center;gap:10px;padding:7px 10px;border-radius:6px;font-size:13px;width:100%;background:none;border:0;text-align:left}
.st-mi:hover{background:var(--surface-2)}
.st-mi:disabled{opacity:.45;cursor:default;background:none}
.st-err{color:var(--danger);font-size:12px;margin-top:2px}
`;

const palette = ["#2b6cb0", "#4c51bf", "#c05621", "#5a67d8", "#2f855a", "#718096", "#285e61", "#b7791f", "#9b2c2c", "#805ad5"];
function colorFor(name: string) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
}

const isFolder = (i: StartupItem) => i.id.startsWith("userfolder|") || i.id.startsWith("commonfolder|");

/** Short origin like the design: "Registro HKCU\…\Run" or "Pasta Inicializar". */
function origin(t: I18n["t"], i: StartupItem) {
  const p = i.id.slice(0, i.id.indexOf("|"));
  if (p === "hkcu") return <>{t("startup.registry")} <code>HKCU\…\Run</code></>;
  if (p === "hklm") return <>{t("startup.registry")} <code>HKLM\…\Run</code></>;
  if (p === "hklm32") return <>{t("startup.registry")} <code>HKLM\…\WOW6432Node\…\Run</code></>;
  return <>{t("startup.folder")} <code>{t(p === "commonfolder" ? "startup.folderAll" : "startup.folderUser")}</code></>;
}

/** Executable path out of a command line, for "Abrir local do arquivo". */
function exeOf(command: string): string {
  const c = command.trim();
  if (c.startsWith('"')) {
    const end = c.indexOf('"', 1);
    return end > 0 ? c.slice(1, end) : c.slice(1);
  }
  const m = c.match(/^(.+?\.(exe|bat|cmd|com|lnk|vbs|ps1))(\s|$)/i);
  return m ? m[1] : c.split(" ")[0];
}

export default function Startup() {
  const { t } = useI18n();
  const [items, setItems] = useState<StartupItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [rowError, setRowError] = useState<Record<string, string>>({});
  const [menu, setMenu] = useState<{ item: StartupItem; x: number; y: number } | null>(null);
  const [admin, setAdmin] = useState(true);
  const menuRef = useRef<HTMLDivElement>(null);

  const load = () => {
    setError(null);
    api.listStartup().then(setItems).catch((e) => { setError(String(e)); setItems([]); });
  };

  useEffect(() => {
    load();
    api.systemInfo().then((s) => setAdmin(s.isAdmin)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(null); };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("mousedown", close); window.removeEventListener("keydown", esc); };
  }, [menu]);

  const all = useMemo(() => items ?? [], [items]);
  const counts = { all: all.length, registry: all.filter((i) => !isFolder(i)).length, folder: all.filter(isFolder).length };
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((i) =>
      (tab === "all" || (tab === "folder") === isFolder(i)) &&
      (!q || i.name.toLowerCase().includes(q) || i.command.toLowerCase().includes(q) || i.location.toLowerCase().includes(q)));
  }, [all, tab, query]);

  const enabled = all.filter((i) => i.enabled).length;
  const missing = all.filter((i) => !i.targetExists);
  const lockedMachine = !admin && all.some((i) => i.scope === "machine");

  async function toggle(item: StartupItem, on: boolean) {
    setMenu(null);
    setBusy((b) => new Set(b).add(item.id));
    setRowError((r) => { const n = { ...r }; delete n[item.id]; return n; });
    try {
      await api.setStartupEnabled(item.id, on);
      setItems((list) => list?.map((i) => (i.id === item.id ? { ...i, enabled: on } : i)) ?? null);
    } catch (e) {
      setRowError((r) => ({ ...r, [item.id]: String(e) }));
    } finally {
      setBusy((b) => { const n = new Set(b); n.delete(item.id); return n; });
    }
  }

  function openMenu(item: StartupItem, el: HTMLElement) {
    const r = el.getBoundingClientRect();
    setMenu({ item, x: Math.max(8, r.right - 272), y: Math.min(r.bottom + 4, window.innerHeight - 200) });
  }

  if (!items) return <div className="page"><style>{css}</style><Loading text={t("startup.reading")} /></div>;

  const missingNames = missing.slice(0, 3).map((i) => i.name).join(", ") + (missing.length > 3 ? "…" : "");

  return (
    <div className="page">
      <style>{css}</style>
      <PageHeader
        title={t("startup.title")}
        subtitle={t("startup.sub")}
        stats={[
          { value: `${enabled} / ${all.length}`, label: t("startup.active") },
          { value: missing.length, label: t("startup.missing"), accent: missing.length > 0 },
        ]}
      >
        <button className="btn ghost" onClick={() => { setItems(null); load(); }} title={t("startup.refresh")} aria-label={t("startup.refresh")}>
          <RefreshCw size={15} />
        </button>
      </PageHeader>

      {lockedMachine && (
        <div className="banner"><ShieldAlert size={16} style={{ color: "var(--warn)" }} />
          {t("startup.lockedMachine")}
        </div>
      )}
      {missing.length > 0 && (
        <div className="banner"><AlertTriangle size={16} style={{ color: "var(--warn)" }} />
          {missing.length === 1
            ? t("startup.missingOne", { names: missingNames })
            : t("startup.missingMany", { n: missing.length, names: missingNames })}
        </div>
      )}
      {error && <div className="banner" style={{ background: "var(--danger-soft)" }}>{error}</div>}

      <div className="st-tools">
        <div className="st-tabs">
          {(["all", "registry", "folder"] as const).map((id) => (
            <button key={id} className={`st-tab ${tab === id ? "on" : ""}`} onClick={() => setTab(id)}>
              {t(`startup.tab.${id}`)}<span className="n num">{counts[id]}</span>
            </button>
          ))}
        </div>
        <label className="st-search"><Search size={14} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("startup.search")} />
        </label>
      </div>

      {shown.length === 0 ? (
        <Empty title={t(all.length === 0 ? "startup.emptyAll" : "startup.emptySearch")} />
      ) : (
        <table className="st-table">
          <thead><tr><th>{t("startup.col.item")}</th><th>{t("startup.col.origin")}</th><th>{t("startup.col.status")}</th><th style={{ width: 36 }} /></tr></thead>
          <tbody>
            {shown.map((i) => {
              const locked = i.scope === "machine" && !admin;
              return (
                <tr key={i.id} className={`${i.enabled ? "" : "off"} ${menu?.item.id === i.id ? "sel" : ""}`}>
                  <td>
                    <div className="st-app">
                      <div className="st-ico" style={{ background: colorFor(i.name) }}>{i.name.charAt(0).toUpperCase()}</div>
                      <div style={{ minWidth: 0 }}>
                        <div className="st-name">{i.name}{!i.targetExists && <span className="st-pill">{t("startup.fileMissing")}</span>}</div>
                        <div className="st-cmd" title={i.command}>{i.command}</div>
                        {rowError[i.id] && <div className="st-err">{rowError[i.id]}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="st-src" title={i.location}>{origin(t, i)}</td>
                  <td>
                    <button className="st-tg" disabled={busy.has(i.id) || locked} onClick={() => toggle(i, !i.enabled)}
                      role="switch" aria-checked={i.enabled} aria-label={t(i.enabled ? "startup.disable" : "startup.enable", { name: i.name })}
                      title={locked ? t("common.needsAdmin") : undefined}>
                      <span className={`st-sw ${i.enabled ? "on" : ""}`} />{t(i.enabled ? "startup.enabled" : "startup.disabled")}
                    </button>
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <button className="st-more" aria-label={t("startup.more", { name: i.name })} onClick={(e) => openMenu(i, e.currentTarget)}>
                      <MoreHorizontal size={16} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {menu && (
        <div className="st-menu" ref={menuRef} style={{ left: menu.x, top: menu.y }} role="menu">
          <div className="st-mhead" title={menu.item.command}>{exeOf(menu.item.command)}</div>
          <button className="st-mi" role="menuitem" onClick={() => { revealItemInDir(exeOf(menu.item.command)).catch(() => {}); setMenu(null); }}>
            <FolderOpen size={16} />{t("startup.openLocation")}
          </button>
          <button className="st-mi" role="menuitem" disabled={menu.item.scope === "machine" && !admin}
            onClick={() => toggle(menu.item, !menu.item.enabled)}>
            <Power size={16} />{t(menu.item.enabled ? "startup.disableBoot" : "startup.enableBoot")}
          </button>
          <button className="st-mi" role="menuitem" onClick={() => { navigator.clipboard.writeText(menu.item.command).catch(() => {}); setMenu(null); }}>
            <Copy size={16} />{t("startup.copy")}
          </button>
          <button className="st-mi" role="menuitem"
            onClick={() => { openUrl(`https://www.google.com/search?q=${encodeURIComponent(t("startup.webQuery", { name: menu.item.name }))}`).catch(() => {}); setMenu(null); }}>
            <Search size={16} />{t("startup.searchWeb")}
          </button>
        </div>
      )}
    </div>
  );
}
