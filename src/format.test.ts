import { describe, it, expect } from "vitest";
import { bytes, date, num } from "./format";

describe("format por idioma", () => {
  it("mantém o português como padrão", () => {
    expect(bytes(1932735283)).toBe("1,8 GB");
    expect(date("20240214")).toBe("14/02/2024");
  });

  it("formata tamanho em inglês com ponto decimal", () => {
    expect(bytes(1932735283, "en")).toBe("1.8 GB");
  });

  it("formata data em inglês como mês/dia/ano", () => {
    expect(date("20240214", "en")).toBe("02/14/2024");
  });

  it("formata números inteiros com o separador do idioma", () => {
    expect(num(12345)).toBe("12.345");
    expect(num(12345, "en")).toBe("12,345");
  });

  it("continua devolvendo traço para valores ausentes", () => {
    expect(bytes(null, "en")).toBe("—");
    expect(date("abc", "en")).toBe("—");
  });
});
