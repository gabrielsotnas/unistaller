import { useState } from "react";
import { RotateCcw, Trash2, Archive } from "lucide-react";
import { api } from "../api";
import { bytes, dateTime } from "../format";
import { PageHeader, Loading, Empty } from "../components";
import { useLoad } from "../hooks";

export default function History() {
  const { data: ops, error, loading, reload } = useLoad(api.listHistory);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  async function act(id: string, kind: "restore" | "purge") {
    setBusy(id);
    setMsg(null);
    try {
      if (kind === "restore") await api.restoreOp(id); else await api.purgeOp(id);
      setMsg({ text: kind === "restore" ? "Restaurado." : "Excluído de vez." });
    } catch (e) {
      setMsg({ text: String(e), err: true });
    } finally {
      setBusy(null);
      setConfirm(null);
      reload();
    }
  }

  const total = (ops ?? []).reduce((s, o) => s + o.totalBytes, 0);

  return (
    <div className="page">
      <PageHeader
        title="Histórico"
        subtitle="Tudo o que foi removido fica aqui. Restaure com um clique."
        stats={ops ? [{ value: ops.length, label: "remoções" }, { value: bytes(total), label: "em quarentena" }] : undefined}
      />
      {msg && <div className={`note ${msg.err ? "err" : ""}`} style={{ padding: 12, borderRadius: 10, background: "var(--surface)", border: "1px solid var(--line)" }}>{msg.text}</div>}
      {loading && !ops && <Loading />}
      {error && <Empty title="Não foi possível ler o histórico">{error}</Empty>}
      {ops && ops.length === 0 && (
        <Empty icon={<Archive size={36} color="var(--faint)" />} title="Nada removido ainda">
          Quando você remover sobras de um programa, elas aparecem aqui.
        </Empty>
      )}
      {ops && ops.length > 0 && (
        <div className="card" style={{ overflow: "hidden" }}>
          {ops.map((o, i) => (
            <div key={o.id} style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 16px", borderTop: i ? "1px solid var(--line)" : undefined }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600 }}>{o.appName}</div>
                <div className="sub" style={{ fontSize: 12 }}>{dateTime(o.date)} · {o.itemCount} {o.itemCount === 1 ? "item" : "itens"}</div>
              </div>
              <span className="num" style={{ color: "var(--muted)" }}>{bytes(o.totalBytes)}</span>
              {confirm === o.id ? (
                <>
                  <span className="why">Não dá para desfazer.</span>
                  <button className="btn" onClick={() => setConfirm(null)}>Cancelar</button>
                  <button className="btn danger" disabled={busy === o.id} onClick={() => act(o.id, "purge")}>Excluir</button>
                </>
              ) : (
                <>
                  <button className="btn primary" disabled={busy === o.id} onClick={() => act(o.id, "restore")}><RotateCcw size={14} />Restaurar</button>
                  <button className="btn ghost" disabled={busy === o.id} title="Excluir de vez" onClick={() => setConfirm(o.id)}><Trash2 size={14} color="var(--danger)" /></button>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
