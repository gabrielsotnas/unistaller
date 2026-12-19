import { Check } from "lucide-react";
import { PageHeader } from "../components";
import { useI18n } from "../I18nProvider";
import { LANGS, THEMES, type ThemeId } from "../settings";

/** Cores da miniatura de cada tema (mesmos valores dos tokens em theme.css). */
const PREVIEW: Record<ThemeId, { chrome: string; surface: string; line: string; text: string; accent: string }> = {
  grafite: { chrome: "#0e0f13", surface: "#15161c", line: "#262833", text: "#ecedf2", accent: "#8b5cf6" },
  claro: { chrome: "#f1f2f6", surface: "#ffffff", line: "#e2e4ea", text: "#15171e", accent: "#4f46e5" },
  oceano: { chrome: "#08101b", surface: "#0d1726", line: "#1d2d45", text: "#e4edf7", accent: "#22c3c9" },
};

export default function Settings() {
  const { t, settings, update } = useI18n();

  return (
    <div className="page">
      <style>{css}</style>
      <PageHeader title={t("settings.title")} subtitle={t("settings.sub")} />

      <section className="set-sec">
        <div className="lbl">{t("settings.theme")}</div>
        <div className="set-grid" role="radiogroup" aria-label={t("settings.theme")}>
          {THEMES.map((id) => {
            const p = PREVIEW[id];
            const on = settings.theme === id;
            return (
              <button key={id} className={`set-opt ${on ? "on" : ""}`} role="radio" aria-checked={on} onClick={() => update({ theme: id })}>
                <div className="set-thumb" style={{ background: p.chrome, borderColor: p.line }}>
                  <div className="set-side">
                    <i style={{ background: p.accent }} />
                    <span style={{ background: p.line }} /><span style={{ background: p.line }} /><span style={{ background: p.line }} />
                  </div>
                  <div className="set-main" style={{ background: p.surface, borderColor: p.line }}>
                    <b style={{ background: p.text }} />
                    <span style={{ background: p.line }} /><span style={{ background: p.line }} />
                    <em style={{ background: p.accent }} />
                  </div>
                </div>
                <div className="set-txt">
                  <div className="set-name">{t(`theme.${id}`)}{on && <Check size={15} />}</div>
                  <div className="set-desc">{t(`theme.${id}.desc`)}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="set-sec">
        <div className="lbl">{t("settings.lang")}</div>
        <div className="set-langs" role="radiogroup" aria-label={t("settings.lang")}>
          {LANGS.map((id) => {
            const on = settings.lang === id;
            return (
              <button key={id} className={`set-lang ${on ? "on" : ""}`} role="radio" aria-checked={on} onClick={() => update({ lang: id })}>
                <span className="set-code">{id.toUpperCase()}</span>{t(`lang.${id}`)}{on && <Check size={15} className="set-check" />}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

const css = `
.set-sec { display: flex; flex-direction: column; gap: 10px; }
.set-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; max-width: 760px; }
.set-opt { text-align: left; padding: 10px; border-radius: var(--r-panel); border: 1px solid var(--line); background: var(--surface); display: flex; flex-direction: column; gap: 10px; transition: border-color .15s, box-shadow .15s; }
.set-opt:hover { border-color: color-mix(in srgb, var(--accent) 45%, var(--line)); }
.set-opt.on { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
.set-thumb { height: 104px; border-radius: 8px; border: 1px solid; display: flex; gap: 6px; padding: 8px; overflow: hidden; }
.set-side { width: 30%; display: flex; flex-direction: column; gap: 6px; }
.set-side i { width: 14px; height: 14px; border-radius: 4px; margin-bottom: 4px; }
.set-side span { height: 6px; border-radius: 3px; }
.set-main { flex: 1; border-radius: 6px; border: 1px solid; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
.set-main b { width: 50%; height: 8px; border-radius: 3px; }
.set-main span { height: 6px; border-radius: 3px; }
.set-main em { margin-top: auto; align-self: flex-end; width: 40%; height: 14px; border-radius: 4px; }
.set-txt { padding: 0 4px 2px; }
.set-name { display: flex; align-items: center; gap: 6px; font-weight: 600; }
.set-name svg { color: var(--accent); }
.set-desc { font-size: 12px; color: var(--muted); }
.set-langs { display: flex; flex-direction: column; gap: 8px; max-width: 360px; }
.set-lang { display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-radius: var(--r-control); border: 1px solid var(--line); background: var(--surface); text-align: left; }
.set-lang:hover { border-color: color-mix(in srgb, var(--accent) 45%, var(--line)); }
.set-lang.on { border-color: var(--accent); background: var(--accent-soft); }
.set-code { font: 600 11px var(--mono); padding: 2px 6px; border-radius: 4px; background: var(--surface-2); color: var(--muted); }
.set-check { margin-left: auto; color: var(--accent); }
`;
