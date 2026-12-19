import { describe, it, expect } from "vitest";
import { pt, en, translate, plural, locale } from "./i18n";

describe("i18n", () => {
  it("traduz uma chave para cada idioma", () => {
    expect(translate("pt", "nav.settings")).toBe("Configurações");
    expect(translate("en", "nav.settings")).toBe("Settings");
  });

  it("substitui variáveis", () => {
    expect(translate("en", "common.ofTotal", { a: 2, b: 5 })).toBe("2 of 5");
    expect(translate("pt", "common.ofTotal", { a: 2, b: 5 })).toBe("2 de 5");
  });

  it("deixa o marcador visível quando falta a variável", () => {
    expect(translate("en", "common.ofTotal", { a: 2 })).toBe("2 of {b}");
  });

  it("escolhe singular ou plural", () => {
    expect(plural("pt", 1, "common.item", "common.items")).toBe("1 item");
    expect(plural("pt", 2, "common.item", "common.items")).toBe("2 itens");
    expect(plural("pt", 0, "common.item", "common.items")).toBe("0 itens");
    expect(plural("en", 1, "common.item", "common.items")).toBe("1 item");
    expect(plural("en", 3, "common.item", "common.items")).toBe("3 items");
  });

  it("formata o número do plural no padrão do idioma", () => {
    expect(plural("pt", 1200, "common.item", "common.items")).toBe("1.200 itens");
    expect(plural("en", 1200, "common.item", "common.items")).toBe("1,200 items");
  });

  it("tem todas as chaves preenchidas nos dois idiomas", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(pt).sort());
    for (const [k, v] of Object.entries(en)) expect(v.trim(), k).not.toBe("");
    for (const [k, v] of Object.entries(pt)) expect(v.trim(), k).not.toBe("");
  });

  it("usa os mesmos marcadores nas duas traduções", () => {
    const marks = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(",");
    for (const k of Object.keys(pt) as (keyof typeof pt)[]) expect(marks(en[k]), k).toBe(marks(pt[k]));
  });

  it("mapeia o idioma para o locale do Intl", () => {
    expect(locale("pt")).toBe("pt-BR");
    expect(locale("en")).toBe("en-US");
  });
});

describe("filtros de Programas", () => {
  it("toda opção de tamanho e data tem texto nos dois idiomas", async () => {
    const { sizeLabels, dateLabels } = await import("./filters");
    for (const v of Object.keys(sizeLabels)) {
      expect(pt).toHaveProperty([`filter.size.${v}`]);
      expect(en).toHaveProperty([`filter.size.${v}`]);
    }
    for (const v of Object.keys(dateLabels)) {
      expect(pt).toHaveProperty([`filter.date.${v}`]);
      expect(en).toHaveProperty([`filter.date.${v}`]);
    }
  });
  it("o texto em português é o mesmo de antes", async () => {
    const { sizeLabels, dateLabels } = await import("./filters");
    for (const [v, s] of Object.entries(sizeLabels)) expect(translate("pt", `filter.size.${v}` as never)).toBe(s);
    for (const [v, s] of Object.entries(dateLabels)) expect(translate("pt", `filter.date.${v}` as never)).toBe(s);
  });
});
