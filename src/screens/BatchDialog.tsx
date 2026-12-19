import { useEffect, useRef, useState } from "react";
import { Check, X, AlertTriangle } from "lucide-react";
import { api, type App } from "../api";
import { useI18n } from "../I18nProvider";

type Row = { app: App; state: "wait" | "run" | "ok" | "still" | "err"; detail?: string };

/**
 * Batch uninstall: runs each uninstaller in silent mode, one after another,
 * then quarantines only the leftovers the engine pre-selected (≥ 75%, not shared).
 */
export default function BatchDialog({ apps, onClose }: { apps: App[]; onClose: () => void }) {
  const { t, fmt } = useI18n();
  const { bytes, dateTime } = fmt;
  const [rows, setRows] = useState<Row[]>(apps.map((app) => ({ app, state: "wait" })));
  const [started, setStarted] = useState(false);
  const [done, setDone] = useState(false);
  const [wantRp, setWantRp] = useState(true);
  const [rpMsg, setRpMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const cancel = useRef(false);

  useEffect(() => () => { cancel.current = true; }, []);

  const set = (i: number, r: Partial<Row>) => setRows((xs) => xs.map((x, j) => (j === i ? { ...x, ...r } : x)));

  async function start(skipRp = false) {
    setStarted(true);
    setRpMsg(null);
    if (wantRp && !skipRp) {
      setRpMsg({ text: t("un.creatingRp") });
      try {
        const rp = await api.createRestorePoint(apps[0].id);
        setRpMsg({ text: rp.status === "created" ? t("batch.rpCreated") : t("batch.rpExists", { date: rp.date ? dateTime(rp.date) : t("batch.lessThanDay") }) });
      } catch (e) {
        setRpMsg({ text: String(e), err: true });
        setStarted(false);
        return;
      }
    }
    for (let i = 0; i < apps.length && !cancel.current; i++) {
      const app = apps[i];
      set(i, { state: "run" });
      try {
        const r = await api.uninstallApp(app.id, true);
        if (r.stillInstalled) { set(i, { state: "still", detail: t("batch.still") }); continue; }
        const left = (await api.scanLeftovers(app.id)).filter((l) => l.selected);
        let freed = 0;
        if (left.length) freed = (await api.removeLeftovers(app.id, left)).totalBytes;
        set(i, { state: "ok", detail: left.length ? t("batch.left", { n: left.length, size: bytes(freed) }) : t("batch.noLeft") });
      } catch (e) {
        set(i, { state: "err", detail: String(e) });
      }
    }
    setDone(true);
  }

  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--overlay)", display: "grid", placeItems: "center", zIndex: 10 }}>
      <div className="card" style={{ width: 520, maxHeight: "80vh", overflow: "auto", padding: 22, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          <b style={{ fontSize: 17, flex: 1 }}>{t("batch.title", { n: apps.length })}</b>
          {(!started || done) && <button className="btn ghost" style={{ border: 0, padding: 6 }} onClick={onClose} title={t("common.close")}><X size={16} /></button>}
        </div>
        <div className="sub" style={{ fontSize: 13 }}>{t("batch.sub")}</div>
        {!started && !rpMsg?.err && (
          <div className={`switch ${wantRp ? "on" : ""}`} onClick={() => setWantRp(!wantRp)}>
            <i /> {t("un.wantRp")}
          </div>
        )}
        {rpMsg && <div className={`note ${rpMsg.err ? "err" : ""}`}>{rpMsg.text}</div>}
        {rows.map((r) => (
          <div key={r.app.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ width: 18, display: "grid", placeItems: "center" }}>
              {r.state === "run" && <div className="spin" style={{ width: 14, height: 14 }} />}
              {r.state === "ok" && <Check size={16} color="var(--ok)" />}
              {(r.state === "still" || r.state === "err") && <AlertTriangle size={16} color="var(--warn)" />}
            </span>
            <span style={{ flex: 1 }}>{r.app.name}</span>
            <span className="why">{r.detail}</span>
          </div>
        ))}
        {!started && !rpMsg?.err && <button className="btn danger" onClick={() => start()}>{t("batch.all")}</button>}
        {!started && rpMsg?.err && (
          <div className="actions" style={{ flexDirection: "column" }}>
            <button className="btn danger" onClick={() => start(true)}>{t("un.continueNoRp")}</button>
            <button className="btn ghost" onClick={onClose}>{t("common.cancel")}</button>
          </div>
        )}
        {done && <button className="btn" onClick={onClose}>{t("common.close")}</button>}
      </div>
    </div>
  );
}
