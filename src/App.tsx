import { useEffect, useState } from "react";
import { LayoutGrid, Sparkles, HardDrive, Rocket, History as HistoryIcon, ShieldAlert, Settings as SettingsIcon } from "lucide-react";
import { api, type Drive } from "./api";
import { useI18n } from "./I18nProvider";
import Programs from "./screens/Programs";
import Cleaner from "./screens/Cleaner";
import Disk from "./screens/Disk";
import Startup from "./screens/Startup";
import History from "./screens/History";
import Settings from "./screens/Settings";
import "./theme.css";

const screens = [
  { id: "programs", label: "nav.programs", icon: LayoutGrid, el: Programs },
  { id: "cleaner", label: "nav.cleaner", icon: Sparkles, el: Cleaner },
  { id: "disk", label: "nav.disk", icon: HardDrive, el: Disk },
  { id: "startup", label: "nav.startup", icon: Rocket, el: Startup },
  { id: "history", label: "nav.history", icon: HistoryIcon, el: History },
  { id: "settings", label: "nav.settings", icon: SettingsIcon, el: Settings },
] as const;

export default function App() {
  const { t, fmt } = useI18n();
  const [current, setCurrent] = useState<(typeof screens)[number]["id"]>("programs");
  const [admin, setAdmin] = useState(true);
  const [sys, setSys] = useState<Drive | null>(null);

  useEffect(() => {
    api.systemInfo().then((s) => setAdmin(s.isAdmin)).catch(() => {});
    api.listDrives().then((d) => setSys(d.find((x) => x.letter.toUpperCase() === "C") ?? d[0] ?? null)).catch(() => {});
  }, []);

  const Screen = screens.find((s) => s.id === current)!.el;
  const used = sys ? sys.size - sys.free : 0;

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand"><div className="logo" />Unistaller</div>
        {screens.map(({ id, label, icon: Icon }) => (
          <button key={id} className={`nav ${current === id ? "on" : ""}`} onClick={() => setCurrent(id)}>
            <Icon size={18} strokeWidth={1.7} />{t(label)}
          </button>
        ))}
        <div className="side-foot">
          {!admin && (
            <div style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--warn)", marginBottom: sys ? 10 : 0 }}>
              <ShieldAlert size={16} /> {t("side.noAdmin")}
            </div>
          )}
          {sys && (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                <span>{t("side.disk", { letter: sys.letter })}</span>
                <span className="num">{fmt.bytes(used)} / {fmt.bytes(sys.size)}</span>
              </div>
              <div className="bar"><i style={{ width: `${(used / sys.size) * 100}%` }} /></div>
            </>
          )}
        </div>
      </aside>
      <main className="canvas"><Screen /></main>
    </div>
  );
}
