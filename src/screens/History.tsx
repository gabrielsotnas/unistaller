import { useState } from "react";
import { RotateCcw, Trash2, Archive } from "lucide-react";
import { api } from "../api";
import { PageHeader, Loading, Empty } from "../components";
import { useLoad } from "../hooks";
import { useI18n } from "../I18nProvider";

export default function History() {
  const { t, plural, fmt } = useI18n();
  const { data: ops, error, loading, reload } = useLoad(api.listHistory);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  async function act(id: string, kind: "restore" | "purge") {
    setBusy(id);
    setMsg(null);
    try {
      if (kind === "restore") await api.restoreOp(id); else await api.purgeOp(id);
      setMsg({ text: t(kind === "restore" ? "history.restored" : "history.purged") });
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
        title={t("history.title")}
        subtitle={t("history.sub")}
        stats={ops ? [{ value: ops.length, label: t("history.removals") }, { value: fmt.bytes(total), label: t("history.quarantine") }] : undefined}
      />
      {msg && <div className={`note ${msg.err ? "err" : ""}`} style={{ padding: 12, borderRadius: 10, background: "var(--surface)", border: "1px solid var(--line)" }}>{msg.text}</div>}
      {loading && !ops && <Loading text={t("common.loading")} />}
      {error && <Empty title={t("history.readError")}>{error}</Empty>}
      {ops && ops.length === 0 && (
        <Empty icon={<Archive size={36} color="var(--faint)" />} title={t("history.empty")}>
          {t("history.emptyHint")}
        </Empty>
      )}
      {ops && ops.length > 0 && (
        <div className="card" style={{ overflow: "hidden" }}>
          {ops.map((o, i) => (
            <div key={o.id} style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 16px", borderTop: i ? "1px solid var(--line)" : undefined }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600 }}>{o.appName}</div>
                <div className="sub" style={{ fontSize: 12 }}>{fmt.dateTime(o.date)} · {plural(o.itemCount, "common.item", "common.items")}</div>
              </div>
              <span className="num" style={{ color: "var(--muted)" }}>{fmt.bytes(o.totalBytes)}</span>
              {confirm === o.id ? (
                <>
                  <span className="why">{t("history.noUndo")}</span>
                  <button className="btn" onClick={() => setConfirm(null)}>{t("common.cancel")}</button>
                  <button className="btn danger" disabled={busy === o.id} onClick={() => act(o.id, "purge")}>{t("history.delete")}</button>
                </>
              ) : (
                <>
                  <button className="btn primary" disabled={busy === o.id} onClick={() => act(o.id, "restore")}><RotateCcw size={14} />{t("history.restore")}</button>
                  <button className="btn ghost" disabled={busy === o.id} title={t("history.purge")} onClick={() => setConfirm(o.id)}><Trash2 size={14} color="var(--danger)" /></button>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
