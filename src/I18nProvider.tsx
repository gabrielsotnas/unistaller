// Contexto com idioma, tema e textos traduzidos. A lógica fica em settings.ts e i18n.ts.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { applyTheme, loadSettings, saveSettings, type Settings } from "./settings";
import { plural, translate, type Key, type Vars } from "./i18n";
import * as format from "./format";

function build(settings: Settings, update: (s: Partial<Settings>) => void) {
  const { lang } = settings;
  return {
    settings,
    lang,
    update,
    t: (key: Key, vars?: Vars) => translate(lang, key, vars),
    plural: (n: number, one: Key, many: Key, vars?: Vars) => plural(lang, n, one, many, vars),
    fmt: {
      bytes: (n: number | null | undefined) => format.bytes(n, lang),
      num: (n: number) => format.num(n, lang),
      date: (s: string | null | undefined) => format.date(s, lang),
      dateTime: (iso: string) => format.dateTime(iso, lang),
      time: (d: Date) => format.time(d, lang),
      shortDate: (d: Date) => format.shortDate(d, lang),
    },
  };
}

export type I18n = ReturnType<typeof build>;

const Ctx = createContext<I18n>(build(loadSettings(), () => {}));

export function I18nProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const update = useCallback((patch: Partial<Settings>) => setSettings((prev) => ({ ...prev, ...patch })), []);
  useEffect(() => {
    saveSettings(settings);
    applyTheme(settings.theme);
    document.documentElement.lang = settings.lang === "en" ? "en" : "pt-BR";
  }, [settings]);
  const value = useMemo(() => build(settings, update), [settings, update]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useI18n = () => useContext(Ctx);
