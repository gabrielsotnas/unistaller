import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { HardDrive, Disc3, Info, Check, AlertTriangle } from "lucide-react";
import { api, type Drive } from "../api";
import { bytes, percent } from "../format";
import { PageHeader, Empty, Loading } from "../components";

// Screen-scoped styles, following design/telas/disco.html (approved screen).
const css = `
.dk-drives{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px}
.dk-drive{background:linear-gradient(180deg,rgba(255,255,255,.025),transparent 90px),var(--surface);border:1px solid var(--line);border-radius:var(--r-panel);padding:16px;display:flex;flex-direction:column;gap:12px;min-width:0}
.dk-drive.busy{border-color:color-mix(in srgb,var(--accent) 55%,var(--line));background:linear-gradient(180deg,var(--accent-soft),transparent 140px),var(--surface)}
.dk-top{display:flex;align-items:center;gap:12px}
.dk-ico{width:40px;height:40px;border-radius:10px;background:var(--surface-2);display:grid;place-items:center;flex:none;color:var(--muted)}
.busy .dk-ico{color:var(--accent)}
.dk-name{font-weight:600;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dk-model{font-size:12px;color:var(--muted);white-space:nowrap}
.dk-type{margin-left:auto;font-size:11px;font-weight:700;letter-spacing:.06em;padding:3px 9px;border-radius:10px;flex:none}
.dk-type.ssd{background:var(--accent-soft);color:#b69cff}
.dk-type.hd{background:var(--surface-2);color:var(--muted);border:1px solid var(--line)}
.dk-cap{font-size:12px;color:var(--muted);display:flex;justify-content:space-between}
.dk-cap b{color:var(--text);font-weight:600}
.dk-cap + .bar{margin-top:-6px;height:8px}
.dk-drive .bar i.gray{background:#4a4d5c}
.dk-meta{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.dk-m{background:var(--surface-2);border-radius:8px;padding:7px 10px}
.dk-m span{display:block;font-size:11px;color:var(--faint)}
.dk-m b{font-size:13px;font-weight:600}
.dk-dot{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:6px;vertical-align:1px;background:currentColor}
.dk-note{font-size:12px;color:var(--muted);display:flex;gap:8px;align-items:flex-start;padding:8px 10px;border-radius:8px;border:1px dashed var(--line)}
.dk-note svg{color:var(--accent);flex:none;margin-top:1px}
.dk-note.err{border-color:var(--danger);color:var(--text)} .dk-note.err svg{color:var(--danger)}
.dk-frag{display:flex;align-items:center;gap:10px;font-size:12px;color:var(--muted)}
.dk-frag .bar{flex:1;margin:0}
.dk-frag b{font-weight:600}
.dk-act{margin-top:auto;display:flex;gap:8px}
.dk-act .btn{flex:1}
.dk-prog{display:flex;flex-direction:column;gap:6px}
.dk-prog .row{display:flex;justify-content:space-between;font-size:12px;color:var(--muted)}
.dk-prog .bar{height:8px}
.dk-prog .bar i{width:35%;background:linear-gradient(90deg,color-mix(in srgb,var(--accent) 60%,#000),var(--accent));animation:dk-slide 1.4s ease-in-out infinite}
@keyframes dk-slide{0%{transform:translateX(-100%)}100%{transform:translateX(290%)}}
.dk-log{display:flex;flex-direction:column;gap:9px;margin-top:12px}
.dk-li{display:flex;gap:10px;font-size:13px;align-items:baseline}
.dk-li .w{color:var(--faint);font-size:12px;width:52px;flex:none}
.dk-li .r{margin-left:auto;color:var(--muted);font-size:12px;white-space:nowrap}
`;

type Busy = "analyze" | "optimize";
interface LogItem { at: Date; text: string; detail: string; failed?: boolean }

const isSsd = (d: Drive) => d.media === "SSD";
const isHdd = (d: Drive) => d.media === "HDD";
const healthColor = (h: string) =>
  h === "Saudável" ? "var(--ok)" : h === "Desconhecido" ? "var(--muted)" : h === "Atenção" ? "var(--warn)" : "var(--danger)";
const fragColor = (p: number) => (p > 10 ? "var(--warn)" : "var(--ok)");
const actionName = (d: Drive) => (isSsd(d) ? "TRIM" : isHdd(d) ? "Desfragmentação" : "Otimização");

function duration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

function DriveCard({ d, busy, frag, error, confirming, onAnalyze, onOptimize, onConfirm, onCancel }: {
  d: Drive; busy?: Busy; frag?: number; error?: string; confirming: boolean;
  onAnalyze: () => void; onOptimize: () => void; onConfirm: () => void; onCancel: () => void;
}) {
  const used = d.size - d.free;
  const ssd = isSsd(d);
  const hdd = isHdd(d);
  const Icon = ssd ? HardDrive : Disc3;
  const name = `${d.letter}: ${d.label || (d.letter === "C" ? "Sistema" : "Disco local")}`;
  const optimizeLabel = ssd ? "Executar TRIM" : hdd ? "Desfragmentar" : "Otimizar";

  return (
    <div className={`dk-drive ${busy ? "busy" : ""}`}>
      <div className="dk-top">
        <div className="dk-ico"><Icon size={22} strokeWidth={1.6} /></div>
        <div style={{ minWidth: 0 }}>
          <div className="dk-name">{name}</div>
          <div className="dk-model">{[d.fs, bytes(d.size)].filter(Boolean).join(" · ")}</div>
        </div>
        <span className={`dk-type ${ssd ? "ssd" : "hd"}`} title={hdd || ssd ? undefined : "Tipo de mídia não identificado"}>
          {ssd ? "SSD" : hdd ? "HD" : "?"}
        </span>
      </div>

      <div className="dk-cap"><span><b className="num">{bytes(used)}</b> usados</span><span className="num">{bytes(d.free)} livres</span></div>
      <div className="bar"><i className={ssd ? undefined : "gray"} style={{ width: `${d.size ? (used / d.size) * 100 : 0}%` }} /></div>

      {busy ? (
        <div className="dk-prog">
          <div className="row">
            <span style={{ color: "var(--accent)", fontWeight: 600 }}>
              {busy === "analyze" ? "Analisando…" : ssd ? "Executando TRIM…" : hdd ? "Desfragmentando…" : "Otimizando…"}
            </span>
            <span>{busy === "optimize" && hdd ? "pode levar bastante tempo" : "aguarde"}</span>
          </div>
          <div className="bar"><i /></div>
        </div>
      ) : (
        <div className="dk-meta">
          <div className="dk-m"><span>Saúde</span><b style={{ color: healthColor(d.health) }}><i className="dk-dot" />{d.health}</b></div>
          <div className="dk-m"><span>Uso</span><b className="num">{d.size ? percent((used / d.size) * 100) : "—"}</b></div>
        </div>
      )}

      {!ssd && frag != null && (
        <div className="dk-frag">
          <span>Fragmentação</span>
          <div className="bar"><i style={{ width: `${Math.max(frag, 2)}%`, background: fragColor(frag) }} /></div>
          <b className="num" style={{ color: fragColor(frag) }}>{frag}% fragmentado</b>
        </div>
      )}

      {error ? (
        <div className="dk-note err"><AlertTriangle size={15} strokeWidth={1.8} /><span>{error}</span></div>
      ) : ssd ? (
        <div className="dk-note"><Info size={15} strokeWidth={1.8} /><span>Desfragmentar um SSD não é recomendado: só gasta ciclos de escrita. O TRIM informa os blocos livres ao controlador.</span></div>
      ) : hdd ? (
        <div className="dk-note"><Check size={15} strokeWidth={1.8} />
          <span>{frag == null
            ? "Analise para ver a fragmentação. Recomendado desfragmentar acima de 10%."
            : frag > 10 ? "Recomendado desfragmentar (acima de 10%)." : "Fragmentação baixa: não precisa desfragmentar agora."}</span>
        </div>
      ) : (
        <div className="dk-note"><Info size={15} strokeWidth={1.8} /><span>Não foi possível identificar se é SSD ou HD. O Windows escolhe a otimização adequada.</span></div>
      )}

      <div className="dk-act">
        {confirming ? (
          <>
            <button className="btn" onClick={onCancel}>Voltar</button>
            <button className="btn primary" onClick={onConfirm}>Confirmar {actionName(d).toLowerCase()}</button>
          </>
        ) : (
          <>
            {!ssd && <button className="btn" disabled={!!busy} onClick={onAnalyze}>Analisar</button>}
            <button className="btn primary" disabled={!!busy} onClick={onOptimize}>{optimizeLabel}</button>
          </>
        )}
      </div>
    </div>
  );
}

function setKey<T>(set: Dispatch<SetStateAction<Record<string, T>>>, k: string, v: T | undefined) {
  set((prev) => {
    const n = { ...prev };
    if (v === undefined) delete n[k]; else n[k] = v;
    return n;
  });
}

export default function Disk() {
  const [drives, setDrives] = useState<Drive[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Record<string, Busy>>({});
  const [frag, setFrag] = useState<Record<string, number>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState<string | null>(null);
  const [log, setLog] = useState<LogItem[]>([]);

  const load = useCallback(() => {
    setLoadError(null);
    api.listDrives().then(setDrives).catch((e) => { setDrives([]); setLoadError(String(e)); });
  }, []);
  useEffect(load, [load]);

  const addLog = (item: LogItem) => setLog((l) => [item, ...l].slice(0, 8));

  const analyze = async (d: Drive) => {
    setKey<Busy>(setBusy, d.letter, "analyze");
    setKey(setErrors, d.letter, undefined);
    const t0 = Date.now();
    try {
      const p = await api.analyzeDrive(d.letter);
      setKey(setFrag, d.letter, p);
      addLog({ at: new Date(), text: `Análise de ${d.letter}: ${p}% fragmentado`, detail: duration(Date.now() - t0) });
    } catch (e) {
      setKey(setErrors, d.letter, String(e));
      addLog({ at: new Date(), text: `Análise de ${d.letter}: falhou`, detail: "erro", failed: true });
    } finally {
      setKey(setBusy, d.letter, undefined);
    }
  };

  const optimize = async (d: Drive) => {
    setConfirming(null);
    setKey<Busy>(setBusy, d.letter, "optimize");
    setKey(setErrors, d.letter, undefined);
    const t0 = Date.now();
    try {
      await api.optimizeDrive(d.letter, d.media);
      addLog({ at: new Date(), text: `${actionName(d)} em ${d.letter}: concluída`, detail: duration(Date.now() - t0) });
      if (isHdd(d)) setKey(setFrag, d.letter, undefined);
      load();
    } catch (e) {
      setKey(setErrors, d.letter, String(e));
      addLog({ at: new Date(), text: `${actionName(d)} em ${d.letter}: falhou`, detail: "erro", failed: true });
    } finally {
      setKey(setBusy, d.letter, undefined);
    }
  };

  const running = Object.keys(busy).length;

  return (
    <div className="page">
      <style>{css}</style>
      <PageHeader
        title="Otimização de disco"
        subtitle="Cada unidade recebe o tratamento certo para o seu tipo: TRIM para SSD, desfragmentação para HD."
        stats={drives ? [
          { value: drives.length, label: drives.length === 1 ? "unidade" : "unidades" },
          { value: running, label: "em andamento", accent: running > 0 },
        ] : undefined}
      />

      {drives == null ? <Loading text="Lendo unidades…" /> : loadError ? (
        <Empty title="Não foi possível listar os discos">{loadError}</Empty>
      ) : drives.length === 0 ? (
        <Empty title="Nenhuma unidade encontrada" />
      ) : (
        <div className="dk-drives">
          {drives.map((d) => (
            <DriveCard
              key={d.letter} d={d} busy={busy[d.letter]} frag={frag[d.letter]} error={errors[d.letter]}
              confirming={confirming === d.letter}
              onAnalyze={() => analyze(d)}
              onOptimize={() => setConfirming(d.letter)}
              onConfirm={() => optimize(d)}
              onCancel={() => setConfirming(null)}
            />
          ))}
        </div>
      )}

      {log.length > 0 && (
        <div className="card" style={{ padding: 16 }}>
          <div className="lbl">Atividade recente</div>
          <div className="dk-log">
            {log.map((l, i) => (
              <div className="dk-li" key={i}>
                <span className="w num">{l.at.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
                <span style={l.failed ? { color: "var(--danger)" } : undefined}>{l.text}</span>
                <span className="r num">{l.detail}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
