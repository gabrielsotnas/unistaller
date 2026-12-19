import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Folder, Globe, Download, Trash2, Image, FileText, Boxes, ChevronDown, ChevronUp, RotateCw, Check, X } from "lucide-react";
import { api, type CleanRule, type CleanResult } from "../api";
import { Loading, Empty } from "../components";
import { useI18n } from "../I18nProvider";
import { noteText, ruleText } from "../backendText";

type GroupId = "temp" | "update" | "browsers" | "recycle" | "caches" | "logs" | "apps";

/** How the engine's rules are grouped on screen, in display order. Colors follow the theme's accent. */
const GROUPS: { id: GroupId | "other"; color: string; icon: ReactNode; rules: string[] }[] = [
  { id: "temp", color: "var(--accent)", icon: <Folder />, rules: ["user_temp", "windows_temp"] },
  { id: "update", color: "color-mix(in srgb, var(--accent) 60%, var(--text))", icon: <Download />, rules: ["windows_update", "delivery_optimization"] },
  { id: "browsers", color: "color-mix(in srgb, var(--accent) 65%, var(--bg))", icon: <Globe />, rules: ["chrome", "edge", "brave", "opera", "firefox"] },
  { id: "recycle", color: "color-mix(in srgb, var(--accent) 35%, var(--text))", icon: <Trash2 />, rules: ["recycle_bin"] },
  { id: "caches", color: "var(--faint)", icon: <Image />, rules: ["thumbnails", "inet_cache", "gpu_shaders"] },
  { id: "logs", color: "color-mix(in srgb, var(--faint) 60%, var(--bg))", icon: <FileText />, rules: ["windows_logs", "error_reports", "crash_dumps"] },
  { id: "apps", color: "color-mix(in srgb, var(--faint) 75%, var(--accent))", icon: <Boxes />, rules: ["discord", "steam"] },
];

/** Left out of "Recomendado": things the person may still want back. */
const NOT_RECOMMENDED = new Set(["recycle_bin"]);

type Group = (typeof GROUPS)[number] & { items: CleanRule[] };

function groupRules(rules: CleanRule[]): Group[] {
  const known = new Set(GROUPS.flatMap((g) => g.rules));
  const out: Group[] = GROUPS.map((g) => ({ ...g, items: g.rules.map((id) => rules.find((r) => r.id === id)).filter((r): r is CleanRule => !!r) }));
  const others = rules.filter((r) => !known.has(r.id));
  if (others.length) out.push({ id: "other", color: "var(--line-strong)", icon: <Folder />, rules: others.map((r) => r.id), items: others });
  return out.filter((g) => g.items.length > 0);
}

const browserOpen = (r: CleanRule) => !!r.note?.startsWith("Feche");
const isRecommended = (r: CleanRule, admin: boolean) =>
  (admin || !r.requiresAdmin) && !NOT_RECOMMENDED.has(r.id) && !browserOpen(r) && r.sizeBytes > 0;

type Preset = "rec" | "all" | "none";

export default function Cleaner() {
  const { t, plural, lang, fmt } = useI18n();
  const bytes = fmt.bytes;
  const splitSize = (n: number): [string, string] => {
    const [v, u] = bytes(n).split(" ");
    return [v, u ?? ""];
  };
  const whenLabel = (d: Date) =>
    new Date().toDateString() === d.toDateString() ? t("common.today", { time: fmt.time(d) }) : `${fmt.shortDate(d)} ${fmt.time(d)}`;
  const gName = (g: Group) => t(`cleaner.g.${g.id}`);
  const gDesc = (g: Group) => (g.id === "other" ? "" : t(`cleaner.g.${g.id}.desc`));
  const gLegend = (g: Group) => t(`cleaner.g.${g.id}.legend`);
  const [rules, setRules] = useState<CleanRule[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanInfo, setScanInfo] = useState<{ at: Date; ms: number } | null>(null);
  const [admin, setAdmin] = useState(true);
  const [freeC, setFreeC] = useState<number | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set(["temp"]));
  const [preset, setPreset] = useState<Preset | null>("rec");
  const [cleaning, setCleaning] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<CleanResult | null>(null);

  const usable = useCallback((r: CleanRule) => admin || !r.requiresAdmin, [admin]);

  const scan = useCallback(async (keepSelection = false) => {
    setScanning(true);
    setError(null);
    setConfirming(false);
    const t0 = performance.now();
    try {
      const [list, sys, drives] = await Promise.all([
        api.scanCleaner(),
        api.systemInfo().catch(() => ({ isAdmin: true })),
        api.listDrives().catch(() => []),
      ]);
      const isAdmin = sys.isAdmin;
      setAdmin(isAdmin);
      setRules(list);
      setScanInfo({ at: new Date(), ms: performance.now() - t0 });
      const c = drives.find((d) => d.letter.toUpperCase().startsWith("C"));
      setFreeC(c ? c.free : null);
      if (keepSelection) {
        setSelected((s) => new Set(list.filter((r) => s.has(r.id) && (isAdmin || !r.requiresAdmin)).map((r) => r.id)));
      } else {
        setSelected(new Set(list.filter((r) => isRecommended(r, isAdmin)).map((r) => r.id)));
        setPreset("rec");
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => { scan(); }, [scan]);

  const groups = useMemo(() => groupRules(rules ?? []), [rules]);
  const found = useMemo(() => (rules ?? []).reduce((a, r) => a + r.sizeBytes, 0), [rules]);
  const chosen = useMemo(() => (rules ?? []).filter((r) => selected.has(r.id)), [rules, selected]);
  const chosenBytes = chosen.reduce((a, r) => a + r.sizeBytes, 0);
  const chosenFiles = chosen.reduce((a, r) => a + r.files, 0);

  const applyPreset = (p: Preset) => {
    setPreset(p);
    setConfirming(false);
    const list = rules ?? [];
    setSelected(new Set(p === "none" ? [] : list.filter((r) => (p === "all" ? usable(r) : isRecommended(r, admin))).map((r) => r.id)));
  };

  const toggle = (ids: string[], on: boolean) => {
    setPreset(null);
    setConfirming(false);
    setSelected((s) => {
      const n = new Set(s);
      ids.forEach((id) => (on ? n.add(id) : n.delete(id)));
      return n;
    });
  };

  const toggleOpen = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });

  const run = async () => {
    if (!confirming) { setConfirming(true); return; }
    setConfirming(false);
    setCleaning(true);
    setResult(null);
    try {
      const r = await api.runCleaner(chosen.map((c) => c.id));
      setResult(r);
      await scan(true);
    } catch (e) {
      setError(String(e));
    } finally {
      setCleaning(false);
    }
  };

  const [heroNum, heroUnit] = splitSize(chosenBytes);
  const dist = groups
    .map((g) => ({ g, size: g.items.filter((r) => selected.has(r.id)).reduce((a, r) => a + r.sizeBytes, 0) }))
    .filter((d) => d.size > 0);

  return (
    <>
      <style>{css}</style>
      <div className="page">
        <div className="head">
          <div><h1>{t("cleaner.title")}</h1><div className="sub">{t("cleaner.sub")}</div></div>
          <div className="cl-tools">
            {(["rec", "all", "none"] as const).map((p) => (
              <button key={p} className={`chip ${preset === p ? "on" : ""}`} disabled={!rules} onClick={() => applyPreset(p)}>
                {t(`cleaner.preset.${p}`)}
              </button>
            ))}
          </div>
        </div>

        {result && (
          <div className="banner">
            <Check size={16} color="var(--ok)" />
            <span className="num">
              {t("cleaner.result", { size: bytes(result.freedBytes), files: fmt.num(result.removedFiles) })}
              {result.skippedFiles > 0 && t("cleaner.resultSkipped", { n: fmt.num(result.skippedFiles) })}
            </span>
            <button className="btn ghost cl-x" onClick={() => setResult(null)} aria-label={t("common.close")}><X size={14} /></button>
          </div>
        )}

        {error && <div className="banner cl-err">{error}</div>}

        {!rules && scanning && <Loading text={t("cleaner.measuring")} />}
        {rules && rules.length === 0 && <Empty title={t("cleaner.nothing")} />}

        {rules && rules.length > 0 && (
          <div className="card cl-list">
            <div className="cl-lh"><span style={{ width: 16 }} /><span>{t("cleaner.col.category")}</span><span className="cl-cnt">{t("cleaner.col.items")}</span><span className="cl-sz">{t("cleaner.col.size")}</span><span style={{ width: 16 }} /></div>
            {groups.map((g) => {
              const usableIds = g.items.filter(usable).map((r) => r.id);
              const on = usableIds.filter((id) => selected.has(id)).length;
              const state = on === 0 ? "" : on === usableIds.length ? "on" : "part";
              const size = g.items.reduce((a, r) => a + r.sizeBytes, 0);
              const files = g.items.reduce((a, r) => a + r.files, 0);
              const multi = g.items.length > 1;
              const isOpen = multi && open.has(g.id);
              const single = multi ? null : g.items[0];
              const disabled = usableIds.length === 0;
              return (
                <div key={g.id} className="cl-group">
                  <div className={`cl-row ${multi ? "click" : ""} ${isOpen ? "open" : ""} ${disabled ? "off" : ""}`} onClick={() => multi && toggleOpen(g.id)}>
                    <Box state={state} disabled={disabled} onClick={() => toggle(usableIds, state !== "on")} />
                    <div className="cl-ico">{g.icon}</div>
                    <div className="cl-main">
                      <div className="cl-nm"><span className="cl-dot" style={{ background: g.color }} />{gName(g)}{single && <Tags r={single} admin={admin} />}</div>
                      <div className="cl-ds">{single ? ruleText(lang, single).description : gDesc(g)}</div>
                    </div>
                    <span className="cl-cnt num">{multi
                      ? t("common.ofTotal", { a: on, b: g.items.length })
                      : g.id === "recycle" ? plural(files, "common.item", "common.items") : plural(files, "common.file", "common.files")}</span>
                    <span className="cl-sz num">{bytes(size)}</span>
                    {multi ? (isOpen ? <ChevronUp className="cl-chev" /> : <ChevronDown className="cl-chev" />) : <span style={{ width: 16 }} />}
                  </div>
                  {isOpen && g.items.map((r) => {
                    const can = usable(r);
                    return (
                      <div key={r.id} className={`cl-row sub ${can && !browserOpen(r) ? "" : "off"}`} title={ruleText(lang, r).description}>
                        <Box state={selected.has(r.id) ? "on" : ""} disabled={!can} onClick={() => toggle([r.id], !selected.has(r.id))} />
                        <div className="cl-main"><span className="cl-nm">{ruleText(lang, r).name}<Tags r={r} admin={admin} /></span></div>
                        <span className="cl-cnt num">{fmt.num(r.files)}</span>
                        <span className="cl-sz num">{bytes(r.sizeBytes)}</span>
                        <span style={{ width: 16 }} />
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <section className="cl-panel">
        <div>
          <div className="lbl">{t("cleaner.recoverable")}</div>
          <b className="cl-hero num">{heroNum}<small>{heroUnit}</small></b>
          <div className="cl-ds num">{t("cleaner.selectedOf", { size: bytes(found) })}</div>
        </div>

        <div className="cl-scan">
          <div><span>{t("cleaner.lastScan")}</span><b>{scanInfo ? whenLabel(scanInfo.at) : "—"}</b></div>
          <div><span>{t("cleaner.duration")}</span><b className="num">{scanInfo ? `${Math.max(1, Math.round(scanInfo.ms / 1000))} s` : "—"}</b></div>
          <div><span>{t("cleaner.files")}</span><b className="num">{fmt.num(chosenFiles)}</b></div>
          <div><span>{t("cleaner.diskAfter")}</span><b className="num" style={{ color: "var(--ok)" }}>{freeC != null ? t("common.free", { size: bytes(freeC + chosenBytes) }) : "—"}</b></div>
        </div>

        {dist.length > 0 && (
          <div>
            <div className="lbl" style={{ marginBottom: 10 }}>{t("cleaner.distribution")}</div>
            <div className="cl-stack">
              {dist.map(({ g, size }) => <i key={g.id} style={{ width: `${(size / chosenBytes) * 100}%`, background: g.color }} />)}
            </div>
            <div className="cl-legend">
              {dist.map(({ g, size }) => (
                <div key={g.id} className="cl-lg">
                  <span className="cl-dot" style={{ background: g.color }} />{gLegend(g)}
                  <span className="v num">{bytes(size)}</span>
                  <span className="p num">{Math.round((size / chosenBytes) * 100)}%</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="cl-actions">
          <button className="btn" disabled={scanning || cleaning} onClick={() => { setResult(null); scan(true); }}>
            {scanning ? <div className="spin" /> : <RotateCw size={15} />}{t("cleaner.rescan")}
          </button>
          <button className="btn danger" disabled={cleaning || scanning || chosen.length === 0} onClick={run}>
            {cleaning
              ? <><div className="spin" />{t("cleaner.cleaning")}</>
              : <><Trash2 size={15} />{confirming ? t("cleaner.confirm", { size: bytes(chosenBytes) }) : t("cleaner.clean", { size: bytes(chosenBytes) })}</>}
          </button>
          {confirming && <button className="btn ghost" onClick={() => setConfirming(false)}>{t("common.cancel")}</button>}
          <div className="cl-note">{t("cleaner.note")}</div>
        </div>
      </section>
    </>
  );
}

function Box({ state, disabled, onClick }: { state: "" | "on" | "part"; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      className={`cl-cb ${state}`}
      role="checkbox"
      aria-checked={state === "on" ? true : state === "part" ? "mixed" : false}
      disabled={disabled}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
    />
  );
}

function Tags({ r, admin }: { r: CleanRule; admin: boolean }) {
  const { t, lang } = useI18n();
  const note = r.note ? noteText(lang, r.note) : "";
  return (
    <>
      {r.requiresAdmin && !admin && <span className="cl-warn">{t("common.needsAdmin")}</span>}
      {browserOpen(r) && <span className="cl-warn" title={note}>{r.note!.includes("navegador") ? t("cleaner.browserOpen") : t("cleaner.appOpen")}</span>}
      {r.note && !browserOpen(r) && <span className="cl-info" title={note}>{t("cleaner.inUse")}</span>}
    </>
  );
}

const css = `
.cl-tools { margin-left: auto; display: flex; gap: 8px; }
.cl-list { overflow: hidden; flex: none; }
.cl-lh { display: flex; align-items: center; gap: 12px; padding: 9px 14px; border-bottom: 1px solid var(--line); font-size: 11.5px; color: var(--faint); text-transform: uppercase; letter-spacing: .05em; }
.cl-lh .cl-cnt { margin-left: auto; color: var(--faint); font-size: 11.5px; }
.cl-lh .cl-sz { font-weight: 400; }
.cl-group + .cl-group { border-top: 1px solid var(--line); }
.cl-row { display: flex; align-items: center; gap: 12px; padding: 8px 14px; }
.cl-row.click { cursor: pointer; }
.cl-row.sub { padding: 6px 14px 6px 46px; background: var(--row-tint); border-top: 1px solid var(--line); }
.cl-row.open { background: var(--accent-soft); box-shadow: inset 3px 0 var(--accent); }
.cl-row.sub .cl-nm { font-size: 13px; font-weight: 400; }
.cl-row.sub .cl-sz { font-weight: 500; color: var(--muted); }
.cl-row.off .cl-nm, .cl-row.off .cl-sz { color: var(--faint); }
.cl-main { min-width: 0; }
.cl-nm { font-weight: 500; display: flex; align-items: center; }
.cl-ds { font-size: 12px; color: var(--muted); }
.cl-dot { display: inline-block; width: 8px; height: 8px; border-radius: 3px; flex: none; margin-right: 7px; }
.cl-ico { width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; background: var(--surface-2); flex: none; }
.cl-ico svg { width: 16px; height: 16px; color: var(--muted); stroke-width: 1.7; }
.cl-cnt { font-size: 12px; color: var(--faint); margin-left: auto; width: 110px; text-align: right; flex: none; }
.cl-sz { width: 78px; text-align: right; font-weight: 600; flex: none; }
.cl-chev { width: 16px; height: 16px; color: var(--faint); flex: none; }
.cl-cb { width: 16px; height: 16px; padding: 0; border-radius: 4px; border: 1.5px solid var(--faint); background: none; flex: none; display: grid; place-items: center; }
.cl-cb:disabled { opacity: .4; cursor: default; }
.cl-cb.on, .cl-cb.part { background: var(--accent); border-color: var(--accent); }
.cl-cb.on::after { content: ""; width: 8px; height: 4px; border-left: 2px solid var(--on-accent); border-bottom: 2px solid var(--on-accent); transform: translateY(-1px) rotate(-45deg); }
.cl-cb.part::after { content: ""; width: 8px; height: 2px; background: var(--on-accent); border-radius: 1px; }
.cl-warn { font-size: 11px; padding: 1px 7px; border-radius: 10px; background: var(--warn-soft); color: var(--warn); margin-left: 8px; font-weight: 500; white-space: nowrap; }
.cl-info { font-size: 11px; padding: 1px 7px; border-radius: 10px; background: var(--surface-2); color: var(--muted); margin-left: 8px; font-weight: 500; }
.cl-err { background: var(--danger-soft); }
.cl-x { margin-left: auto; padding: 4px; }
.cl-panel { width: 340px; flex: none; border-left: 1px solid var(--line); padding: 24px 22px; display: flex; flex-direction: column; gap: 16px; background: linear-gradient(180deg, var(--accent-soft), transparent 200px); overflow: auto; }
.cl-hero { display: block; font: 600 44px/1.05 "Segoe UI Variable Display", "Segoe UI", sans-serif; letter-spacing: -.03em; margin: 6px 0; }
.cl-hero small { font-size: 22px; color: var(--muted); margin-left: 4px; }
.cl-scan { background: color-mix(in srgb, var(--surface) 72%, transparent); border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; display: grid; grid-template-columns: 1fr 1fr; gap: 8px 12px; font-size: 12px; }
.cl-scan span { color: var(--faint); display: block; }
.cl-scan b { font-weight: 600; font-size: 13px; }
.cl-stack { display: flex; height: 12px; border-radius: 6px; overflow: hidden; gap: 2px; background: var(--surface-2); }
.cl-stack i { display: block; height: 100%; min-width: 3px; }
.cl-legend { display: flex; flex-direction: column; gap: 7px; font-size: 12.5px; margin-top: 14px; }
.cl-lg { display: flex; align-items: center; gap: 2px; }
.cl-lg .v { margin-left: auto; color: var(--muted); }
.cl-lg .p { width: 38px; text-align: right; color: var(--faint); font-size: 11.5px; }
.cl-actions { margin-top: auto; display: flex; flex-direction: column; gap: 8px; }
.cl-actions .btn { padding: 11px; width: 100%; }
.cl-actions .btn.danger { box-shadow: 0 6px 18px color-mix(in srgb, var(--danger) 18%, transparent); }
.cl-note { font-size: 12px; color: var(--muted); text-align: center; }
`;
