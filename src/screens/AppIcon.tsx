import { tileColor } from "../hooks";

export function AppIcon({ name, src, big }: { name: string; src?: string; big?: boolean }) {
  return (
    <div className={`ico ${big ? "big" : ""} ${src ? "has-img" : ""}`} style={{ background: tileColor(name) }}>
      {src ? <img src={src} alt="" /> : (name.trim()[0] ?? "?").toUpperCase()}
    </div>
  );
}
