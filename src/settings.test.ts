import { describe, it, expect } from "vitest";
import { DEFAULT_SETTINGS, THEMES, LANGS, parseSettings, loadSettings, saveSettings, applyTheme } from "./settings";

describe("settings", () => {
  it("lista temas e idiomas em ordem explícita", () => {
    expect(THEMES).toEqual(["grafite", "claro", "oceano"]);
    expect(LANGS).toEqual(["pt", "en"]);
  });

  it("usa o padrão quando não há nada salvo", () => {
    expect(parseSettings(null)).toEqual({ theme: "grafite", lang: "pt" });
    expect(DEFAULT_SETTINGS).toEqual({ theme: "grafite", lang: "pt" });
  });

  it("usa o padrão quando o JSON está quebrado", () => {
    expect(parseSettings("{nao é json")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("null")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("[1,2]")).toEqual(DEFAULT_SETTINGS);
  });

  it("troca só o campo desconhecido pelo padrão e mantém o válido", () => {
    expect(parseSettings('{"theme":"rosa","lang":"en"}')).toEqual({ theme: "grafite", lang: "en" });
    expect(parseSettings('{"theme":"oceano","lang":"fr"}')).toEqual({ theme: "oceano", lang: "pt" });
  });

  it("aceita configurações válidas", () => {
    expect(parseSettings('{"theme":"claro","lang":"en"}')).toEqual({ theme: "claro", lang: "en" });
  });

  it("abre com o padrão se o armazenamento falhar ao ler", () => {
    const broken = { getItem: () => { throw new Error("bloqueado"); } };
    expect(loadSettings(broken)).toEqual(DEFAULT_SETTINGS);
  });

  it("lê o que foi salvo e salva no mesmo formato", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    saveSettings({ theme: "oceano", lang: "en" }, storage);
    expect(store.has("unistaller.settings")).toBe(true);
    expect(loadSettings(storage)).toEqual({ theme: "oceano", lang: "en" });
  });

  it("não propaga erro ao salvar", () => {
    const broken = { setItem: () => { throw new Error("cheio"); } };
    expect(() => saveSettings({ theme: "claro", lang: "pt" }, broken)).not.toThrow();
  });

  it("aplica o tema no elemento raiz", () => {
    const attrs: Record<string, string> = {};
    applyTheme("claro", { setAttribute: (k: string, v: string) => { attrs[k] = v; } });
    expect(attrs["data-theme"]).toBe("claro");
  });
});
