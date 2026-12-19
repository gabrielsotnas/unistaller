import { useEffect, useMemo, useState } from "react";
import { Check, X, ShieldCheck, FolderOpen, KeyRound, FileText, ListX, History as HistoryIcon } from "lucide-react";
import { api, type App, type Leftover, type RestorePoint } from "../api";
import { groupLeftovers, setGroup, type GroupKey } from "../leftovers";
import { AppIcon } from "./AppIcon";
import { useI18n } from "../I18nProvider";
import { reasonText } from "../backendText";

type Step = "prepare" | "restore" | "rpfail" | "running" | "scanning" | "review" | "removing" | "done" | "still";

const stepIndex: Record<Step, number> = { prepare: 0, restore: 0, rpfail: 0, running: 1, still: 1, scanning: 2, review: 2, removing: 2, done: 3 };
const stepLabel = ["un.step.prepare", "un.step.run", "un.step.review", "un.step.done"] as const;

function confClass(c: number) {
  return c >= 75 ? "conf-hi" : c >= 40 ? "conf-mid" : "conf-lo";
}

function KindIcon({ kind }: { kind: Leftover["kind"] }) {
  const p = { size: 14, style: { color: "var(--faint)", flex: "none", marginTop: 2 } } as const;
  if (kind === "folder") return <FolderOpen {...p} />;
  if (kind === "file") return <FileText {...p} />;
  if (kind === "value") return <ListX {...p} />;
  return <KeyRound {...p} />;
}

const groupLabel: Record<GroupKey, "un.group.registry" | "un.group.files"> = { registry: "un.group.registry", files: "un.group.files" };

function RestoreNote({ rp }: { rp: RestorePoint }) {
  const { t, fmt } = useI18n();
  const when = rp.date ? fmt.dateTime(rp.date) : "—";
  return (
    <div className="note ok-note" style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
      <HistoryIcon size={14} style={{ flex: "none", marginTop: 2 }} />
      <span>{t(rp.status === "created" ? "un.rpCreated" : "un.rpExists", { date: when })}</span>
    </div>
  );
}

export default function UninstallPanel({ app, icon, onClose, onFinished }: {
  app: App; icon?: string; onClose: () => void; onFinished: () => void;
}) {
  const { t, lang, fmt } = useI18n();
  const { bytes, date } = fmt;
  const [step, setStep] = useState<Step>("prepare");
  const [silent, setSilent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<Leftover[]>([]);
  const [freed, setFreed] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [wantRp, setWantRp] = useState(true);
  const [rp, setRp] = useState<RestorePoint | null>(null);

  useEffect(() => { setStep("prepare"); setError(null); setItems([]); setShowAll(false); setRp(null); }, [app.id]);

  const chosen = useMemo(() => items.filter((i) => i.selected), [items]);
  const groups = useMemo(() => groupLeftovers(items, showAll), [items, showAll]);
  const visibleCount = groups.reduce((n, g) => n + g.items.length, 0);

  async function scan() {
    setStep("scanning");
    try {
      setItems(await api.scanLeftovers(app.id));
      setStep("review");
    } catch (e) { setError(String(e)); setStep("review"); }
  }

  async function uninstall() {
    setError(null);
    if (wantRp && !rp) {
      setStep("restore");
      try { setRp(await api.createRestorePoint(app.id)); }
      catch (e) { setError(String(e)); setStep("rpfail"); return; }
    }
    await runUninstaller();
  }

  async function runUninstaller() {
    setError(null);
    setStep("running");
    try {
      const r = await api.uninstallApp(app.id, silent);
      if (r.stillInstalled) setStep("still");
      else await scan();
    } catch (e) { setError(String(e)); setStep("prepare"); }
  }

  async function remove() {
    if (chosen.length === 0) { setFreed(0); setStep("done"); onFinished(); return; }
    setStep("removing");
    try {
      const op = await api.removeLeftovers(app.id, chosen);
      setFreed(op.totalBytes);
      setStep("done");
      onFinished();
    } catch (e) { setError(String(e)); setStep("review"); }
  }

  const toggle = (id: string) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, selected: !x.selected } : x)));

  return (
    <section className="panel">
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
        <div className="app" style={{ flex: 1 }}>
          <AppIcon name={app.name} src={icon} big />
          <div>
            <div style={{ fontWeight: 600, fontSize: 16, lineHeight: 1.3 }}>{app.name}</div>
            <div className="pub">{[app.version && t("un.version", { v: app.version }), app.sizeBytes ? bytes(app.sizeBytes) : null].filter(Boolean).join(" · ")}</div>
          </div>
        </div>
        <button className="btn ghost" style={{ padding: 6, border: 0 }} onClick={onClose} title={t("common.close")}><X size={16} /></button>
      </div>

      <div>
        <div className="lbl" style={{ marginBottom: 8 }}>{t("un.stepOf", { n: stepIndex[step] + 1, label: t(stepLabel[stepIndex[step]]) })}</div>
        <div className="steps">{[0, 1, 2, 3].map((i) => <div key={i} className={i <= stepIndex[step] ? "d" : ""} />)}</div>
      </div>

      {error && <div className="note err">{error}</div>}

      {step === "prepare" && (
        <>
          <div className="kv">
            <span>{t("un.publisher")}</span><span>{app.publisher || "—"}</span>
            <span>{t("un.installedOn")}</span><span>{date(app.installDate)}</span>
            <span>{t("un.kind")}</span><span>{app.kind === "store" ? t("un.store") : "Win32"}</span>
            {app.installLocation && <><span>{t("un.folder")}</span><span className="mono">{app.installLocation}</span></>}
          </div>
          <div className={`switch ${wantRp ? "on" : ""}`} onClick={() => setWantRp(!wantRp)}>
            <i /> {t("un.wantRp")}
          </div>
          {app.kind === "win32" && (
            <div className={`switch ${silent ? "on" : ""}`} onClick={() => setSilent(!silent)}>
              <i /> {t("un.silent")}
            </div>
          )}
          <div className="note">{t("un.howItWorks")}</div>
          <div className="actions" style={{ flexDirection: "column" }}>
            <button className="btn danger" onClick={uninstall}>{t("un.uninstall")}</button>
            {app.kind === "win32" && (
              <button className="btn ghost" onClick={scan} title={t("un.forceHint")}>{t("un.force")}</button>
            )}
          </div>
        </>
      )}

      {rp && step !== "prepare" && step !== "done" && <RestoreNote rp={rp} />}

      {step === "rpfail" && (
        <>
          <div className="note warn">{t("un.rpFailNote")}</div>
          <div className="actions" style={{ flexDirection: "column" }}>
            <button className="btn danger" onClick={runUninstaller}>{t("un.continueNoRp")}</button>
            <button className="btn ghost" onClick={() => { setError(null); setStep("prepare"); }}>{t("common.cancel")}</button>
          </div>
        </>
      )}

      {(step === "restore" || step === "running" || step === "scanning" || step === "removing") && (
        <div className="empty" style={{ padding: "40px 0" }}>
          <div className="spin" />
          {step === "restore" && <>{t("un.creatingRp")}<div className="sub" style={{ fontSize: 12 }}>{t("un.mayTakeMinute")}</div></>}
          {step === "running" && <>{t("un.waiting")}<div className="sub" style={{ fontSize: 12 }}>{t("un.followWindow")}</div></>}
          {step === "scanning" && t("un.scanning")}
          {step === "removing" && t("un.removing")}
        </div>
      )}

      {step === "still" && (
        <>
          <div className="note warn">{t("un.stillNote")}</div>
          <div className="actions" style={{ flexDirection: "column" }}>
            <button className="btn" onClick={uninstall}>{t("un.retry")}</button>
            <button className="btn ghost" onClick={scan}>{t("un.scanAnyway")}</button>
          </div>
        </>
      )}

      {step === "review" && (
        <>
          <div className="lbl">
            {items.length === 0 ? t("un.noLeftovers") : t("un.found", { n: items.length, size: bytes(items.reduce((s, i) => s + i.sizeBytes, 0)) })}
          </div>
          {groups.map((g) => (
            <div className="lgroup" key={g.key}>
              <div className="lghead">
                {g.key === "registry" ? <KeyRound size={15} /> : <FolderOpen size={15} />}
                <b>{t(groupLabel[g.key])}</b>
                <span className="why">{t("un.groupChecked", { a: g.selected, b: g.items.length })}{g.bytes > 0 ? ` · ${bytes(g.bytes)}` : ""}</span>
                <span style={{ flex: 1 }} />
                <button className="flink" onClick={() => setItems((xs) => setGroup(xs, g.key, g.selected < g.items.length, showAll))}>
                  {t(g.selected < g.items.length ? "un.checkAll" : "un.uncheckAll")}
                </button>
              </div>
              {g.items.map((l) => (
                <div className="left" key={l.id} onClick={() => toggle(l.id)}>
                  <button className={`cb ${l.selected ? "on" : ""}`} aria-label={t("un.select")}>{l.selected && <Check size={12} strokeWidth={3} />}</button>
                  <KindIcon kind={l.kind} />
                  <div style={{ minWidth: 0 }}>
                    <div className="path">{l.path}{l.valueName ? ` → ${l.valueName}` : ""}</div>
                    <div className="why">{l.reasons.map((r) => reasonText(lang, r)).join(" · ")}{l.sizeBytes > 0 ? ` · ${bytes(l.sizeBytes)}` : ""}</div>
                  </div>
                  <span className={`conf ${confClass(l.confidence)}`}>{l.confidence}%</span>
                </div>
              ))}
            </div>
          ))}
          {items.length > visibleCount && (
            <button className="btn ghost" onClick={() => setShowAll(true)}>{t("un.showMore", { n: items.length - visibleCount })}</button>
          )}
          <div className="actions">
            <button className="btn" onClick={() => { setStep("done"); onFinished(); }}>{t("un.skip")}</button>
            <button className="btn danger" disabled={chosen.length === 0} onClick={remove}>
              {t(chosen.length === 1 ? "un.removeOne" : "un.removeMany", { n: chosen.length })}
            </button>
          </div>
          <div className="why" style={{ textAlign: "center" }}>{t("un.quarantineNote")}</div>
        </>
      )}

      {step === "done" && (
        <div className="big-ok">
          <ShieldCheck size={40} color="var(--ok)" />
          <b>{t("un.done")}</b>
          <div className="sub">{freed > 0 ? t("un.freed", { size: bytes(freed) }) : t("un.removed", { name: app.name })}</div>
          <button className="btn" style={{ marginTop: 12 }} onClick={onClose}>{t("common.close")}</button>
        </div>
      )}
    </section>
  );
}
