import { useEffect, useMemo, useState } from "react";
import { Check, X, ShieldCheck, FolderOpen, KeyRound, FileText, ListX, History as HistoryIcon } from "lucide-react";
import { api, type App, type Leftover, type RestorePoint } from "../api";
import { groupLeftovers, setGroup, type GroupKey } from "../leftovers";
import { bytes, date } from "../format";
import { AppIcon } from "./AppIcon";

type Step = "prepare" | "restore" | "rpfail" | "running" | "scanning" | "review" | "removing" | "done" | "still";

const stepIndex: Record<Step, number> = { prepare: 0, restore: 0, rpfail: 0, running: 1, still: 1, scanning: 2, review: 2, removing: 2, done: 3 };
const stepLabel = ["Preparar", "Desinstalador do programa", "Revisar sobras", "Concluído"];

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

const groupLabel: Record<GroupKey, string> = { registry: "Registro", files: "Pastas e arquivos" };

function when(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function RestoreNote({ rp }: { rp: RestorePoint }) {
  return (
    <div className="note ok-note" style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
      <HistoryIcon size={14} style={{ flex: "none", marginTop: 2 }} />
      <span>
        {rp.status === "created"
          ? `Ponto de restauração criado em ${when(rp.date)}.`
          : `Já existe um ponto de restauração de ${when(rp.date)}. O Windows cria no máximo um por dia, então ele vale para esta desinstalação.`}
      </span>
    </div>
  );
}

export default function UninstallPanel({ app, icon, onClose, onFinished }: {
  app: App; icon?: string; onClose: () => void; onFinished: () => void;
}) {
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
            <div className="pub">{[app.version && `Versão ${app.version}`, app.sizeBytes ? bytes(app.sizeBytes) : null].filter(Boolean).join(" · ")}</div>
          </div>
        </div>
        <button className="btn ghost" style={{ padding: 6, border: 0 }} onClick={onClose} title="Fechar"><X size={16} /></button>
      </div>

      <div>
        <div className="lbl" style={{ marginBottom: 8 }}>Passo {stepIndex[step] + 1} de 4 · {stepLabel[stepIndex[step]]}</div>
        <div className="steps">{[0, 1, 2, 3].map((i) => <div key={i} className={i <= stepIndex[step] ? "d" : ""} />)}</div>
      </div>

      {error && <div className="note err">{error}</div>}

      {step === "prepare" && (
        <>
          <div className="kv">
            <span>Editor</span><span>{app.publisher || "—"}</span>
            <span>Instalado em</span><span>{date(app.installDate)}</span>
            <span>Tipo</span><span>{app.kind === "store" ? "Microsoft Store" : "Win32"}</span>
            {app.installLocation && <><span>Pasta</span><span className="mono">{app.installLocation}</span></>}
          </div>
          <div className={`switch ${wantRp ? "on" : ""}`} onClick={() => setWantRp(!wantRp)}>
            <i /> Criar ponto de restauração antes (recomendado)
          </div>
          {app.kind === "win32" && (
            <div className={`switch ${silent ? "on" : ""}`} onClick={() => setSilent(!silent)}>
              <i /> Modo silencioso (sem as telas do desinstalador)
            </div>
          )}
          <div className="note">
            Primeiro roda o desinstalador do próprio programa. Depois o Unistaller procura arquivos, pastas e chaves do registro que ficaram para trás.
          </div>
          <div className="actions" style={{ flexDirection: "column" }}>
            <button className="btn danger" onClick={uninstall}>Desinstalar</button>
            {app.kind === "win32" && (
              <button className="btn ghost" onClick={scan} title="Para programas cujo desinstalador não funciona">Só procurar sobras (remoção forçada)</button>
            )}
          </div>
        </>
      )}

      {rp && step !== "prepare" && step !== "done" && <RestoreNote rp={rp} />}

      {step === "rpfail" && (
        <>
          <div className="note warn">Sem o ponto de restauração, não dá para voltar o Windows a como estava antes. As sobras removidas continuam indo para a quarentena.</div>
          <div className="actions" style={{ flexDirection: "column" }}>
            <button className="btn danger" onClick={runUninstaller}>Continuar sem ponto</button>
            <button className="btn ghost" onClick={() => { setError(null); setStep("prepare"); }}>Cancelar</button>
          </div>
        </>
      )}

      {(step === "restore" || step === "running" || step === "scanning" || step === "removing") && (
        <div className="empty" style={{ padding: "40px 0" }}>
          <div className="spin" />
          {step === "restore" && <>Criando ponto de restauração…<div className="sub" style={{ fontSize: 12 }}>Pode levar um minuto.</div></>}
          {step === "running" && <>Aguardando o desinstalador terminar…<div className="sub" style={{ fontSize: 12 }}>Se abrir uma janela do programa, siga os passos dela.</div></>}
          {step === "scanning" && "Procurando sobras…"}
          {step === "removing" && "Movendo para a quarentena…"}
        </div>
      )}

      {step === "still" && (
        <>
          <div className="note warn">O programa ainda aparece como instalado. Talvez o desinstalador tenha sido cancelado ou precise reiniciar o PC.</div>
          <div className="actions" style={{ flexDirection: "column" }}>
            <button className="btn" onClick={uninstall}>Tentar de novo</button>
            <button className="btn ghost" onClick={scan}>Procurar sobras mesmo assim</button>
          </div>
        </>
      )}

      {step === "review" && (
        <>
          <div className="lbl">
            {items.length === 0 ? "Nenhuma sobra encontrada" : `${items.length} sobras encontradas · ${bytes(items.reduce((s, i) => s + i.sizeBytes, 0))}`}
          </div>
          {groups.map((g) => (
            <div className="lgroup" key={g.key}>
              <div className="lghead">
                {g.key === "registry" ? <KeyRound size={15} /> : <FolderOpen size={15} />}
                <b>{groupLabel[g.key]}</b>
                <span className="why">{g.selected} de {g.items.length} marcados{g.bytes > 0 ? ` · ${bytes(g.bytes)}` : ""}</span>
                <span style={{ flex: 1 }} />
                <button className="flink" onClick={() => setItems((xs) => setGroup(xs, g.key, g.selected < g.items.length, showAll))}>
                  {g.selected < g.items.length ? "Marcar todos" : "Desmarcar todos"}
                </button>
              </div>
              {g.items.map((l) => (
                <div className="left" key={l.id} onClick={() => toggle(l.id)}>
                  <button className={`cb ${l.selected ? "on" : ""}`} aria-label="Selecionar">{l.selected && <Check size={12} strokeWidth={3} />}</button>
                  <KindIcon kind={l.kind} />
                  <div style={{ minWidth: 0 }}>
                    <div className="path">{l.path}{l.valueName ? ` → ${l.valueName}` : ""}</div>
                    <div className="why">{l.reasons.join(" · ")}{l.sizeBytes > 0 ? ` · ${bytes(l.sizeBytes)}` : ""}</div>
                  </div>
                  <span className={`conf ${confClass(l.confidence)}`}>{l.confidence}%</span>
                </div>
              ))}
            </div>
          ))}
          {items.length > visibleCount && (
            <button className="btn ghost" onClick={() => setShowAll(true)}>Mostrar mais {items.length - visibleCount} com baixa confiança</button>
          )}
          <div className="actions">
            <button className="btn" onClick={() => { setStep("done"); onFinished(); }}>Pular</button>
            <button className="btn danger" disabled={chosen.length === 0} onClick={remove}>
              Remover {chosen.length} {chosen.length === 1 ? "item" : "itens"}
            </button>
          </div>
          <div className="why" style={{ textAlign: "center" }}>Tudo vai para a quarentena e pode ser desfeito no Histórico.</div>
        </>
      )}

      {step === "done" && (
        <div className="big-ok">
          <ShieldCheck size={40} color="var(--ok)" />
          <b>Pronto</b>
          <div className="sub">{freed > 0 ? `${bytes(freed)} de sobras foram para a quarentena.` : `${app.name} foi removido.`}</div>
          <button className="btn" style={{ marginTop: 12 }} onClick={onClose}>Fechar</button>
        </div>
      )}
    </section>
  );
}
