import type { ReactNode } from "react";

export function PageHeader({ title, subtitle, stats, children }: {
  title: string; subtitle: string; stats?: { value: ReactNode; label: string; accent?: boolean }[]; children?: ReactNode;
}) {
  return (
    <div className="head">
      <div><h1>{title}</h1><div className="sub">{subtitle}</div></div>
      {stats && (
        <div className="stats">
          {stats.map((s) => (
            <div className="stat" key={s.label}>
              <b className="num" style={s.accent ? { color: "var(--accent)" } : undefined}>{s.value}</b>
              <span>{s.label}</span>
            </div>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return <div className="empty">{icon}<b>{title}</b>{children && <div className="sub">{children}</div>}</div>;
}

export function Loading({ text = "Carregando…" }: { text?: string }) {
  return <div className="empty"><div className="spin" />{text}</div>;
}
