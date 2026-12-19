import { useEffect, useRef, useState } from "react";
import { Check, X, AlertTriangle } from "lucide-react";
import { api, type App } from "../api";
import { bytes, dateTime } from "../format";

type Row = { app: App; state: "wait" | "run" | "ok" | "still" | "err"; detail?: string };

/**
 * Batch uninstall: runs each uninstaller in silent mode, one after another,
 * then quarantines only the leftovers the engine pre-selected (≥ 75%, not shared).
 */
export default function BatchDialog({ apps, onClose }: { apps: App[]; onClose: () => void }) {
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
      setRpMsg({ text: "Criando ponto de restauração…" });
      try {
        const rp = await api.createRestorePoint(apps[0].id);
        setRpMsg({ text: rp.status === "created" ? "Ponto de restauração criado." : `Já existe um ponto de restauração de ${rp.date ? dateTime(rp.date) : "menos de 24 horas"}. O Windows cria no máximo um por dia, então ele vale para estas desinstalações.` });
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
        if (r.stillInstalled) { set(i, { state: "still", detail: "Ainda instalado" }); continue; }
        const left = (await api.scanLeftovers(app.id)).filter((l) => l.selected);
        let freed = 0;
        if (left.length) freed = (await api.removeLeftovers(app.id, left)).totalBytes;
        set(i, { state: "ok", detail: left.length ? `${left.length} sobras · ${bytes(freed)}` : "Sem sobras" });
      } catch (e) {
        set(i, { state: "err", detail: String(e) });
      }
    }
    setDone(true);
  }

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(5,5,8,.6)", display: "grid", placeItems: "center", zIndex: 10 }}>
      <div className="card" style={{ width: 520, maxHeight: "80vh", overflow: "auto", padding: 22, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          <b style={{ fontSize: 17, flex: 1 }}>Desinstalar {apps.length} programas</b>
          {(!started || done) && <button className="btn ghost" style={{ border: 0, padding: 6 }} onClick={onClose}><X size={16} /></button>}
        </div>
        <div className="sub" style={{ fontSize: 13 }}>
          Cada um roda no modo silencioso, um por vez. Só as sobras com alta confiança são removidas, e tudo fica no Histórico para desfazer.
        </div>
        {!started && !rpMsg?.err && (
          <div className={`switch ${wantRp ? "on" : ""}`} onClick={() => setWantRp(!wantRp)}>
            <i /> Criar ponto de restauração antes (recomendado)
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
        {!started && !rpMsg?.err && <button className="btn danger" onClick={() => start()}>Desinstalar todos</button>}
        {!started && rpMsg?.err && (
          <div className="actions" style={{ flexDirection: "column" }}>
            <button className="btn danger" onClick={() => start(true)}>Continuar sem ponto</button>
            <button className="btn ghost" onClick={onClose}>Cancelar</button>
          </div>
        )}
        {done && <button className="btn" onClick={onClose}>Fechar</button>}
      </div>
    </div>
  );
}
