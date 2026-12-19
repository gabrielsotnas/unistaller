import { describe, it, expect } from "vitest";
import { healthText, ruleText, noteText, reasonText } from "./backendText";

describe("motivos das sobras (leftovers.rs)", () => {
  it("traduz os motivos fixos", () => {
    expect(reasonText("en", "Pasta de instalação do programa")).toBe("The program's install folder");
    expect(reasonText("en", "Atalho com o nome do programa")).toBe("Shortcut with the program's name");
    expect(reasonText("en", "Registro de desinstalação que ficou para trás")).toBe("Uninstall entry left behind");
    expect(reasonText("en", "Abria o programa removido junto com o Windows")).toBe("Started the removed program with Windows");
  });

  it("traduz os motivos de nome para pasta e chave", () => {
    expect(reasonText("en", "O nome da pasta é igual ao do programa")).toBe("The folder name matches the program's");
    expect(reasonText("en", "O nome da chave contém o nome do programa")).toBe("The key name contains the program's name");
    expect(reasonText("en", "O nome da pasta parece com o do programa")).toBe("The folder name looks like the program's");
  });

  it("traduz motivos com nomes e números, mantendo os valores", () => {
    expect(reasonText("en", "Fica dentro da pasta do editor (Adobe)")).toBe("Inside the publisher's folder (Adobe)");
    expect(reasonText("en", "Fica dentro da chave do editor (Valve Corp.)")).toBe("Inside the publisher's key (Valve Corp.)");
    expect(reasonText("en", "Também combina com Steam e mais 2")).toBe("Also matches Steam and 2 more");
    expect(reasonText("en", "Também combina com Steam")).toBe("Also matches Steam");
  });

  it("deixa o motivo como veio em português ou quando é desconhecido", () => {
    expect(reasonText("pt", "Pasta de instalação do programa")).toBe("Pasta de instalação do programa");
    expect(reasonText("en", "Motivo novo")).toBe("Motivo novo");
  });
});

const rule = (id: string, name: string, description: string) => ({ id, name, description });

describe("textos que vêm do backend", () => {
  it("traduz a saúde do disco pelos valores que o Rust devolve", () => {
    expect(healthText("en", "Saudável")).toBe("Healthy");
    expect(healthText("en", "Atenção")).toBe("Warning");
    expect(healthText("en", "Com falhas")).toBe("Failing");
    expect(healthText("en", "Desconhecido")).toBe("Unknown");
    expect(healthText("pt", "Saudável")).toBe("Saudável");
  });

  it("mostra a saúde como veio quando o valor é novo", () => {
    expect(healthText("en", "Degradado")).toBe("Degradado");
  });

  it("traduz nome e descrição de regra conhecida", () => {
    const r = ruleText("en", rule("user_temp", "Temporários do usuário", "Arquivos que programas..."));
    expect(r.name).toBe("User temporary files");
    expect(r.description).not.toMatch(/Arquivos/);
  });

  it("mantém nome de marca e traduz só a descrição dos navegadores", () => {
    const r = ruleText("en", rule("chrome", "Google Chrome", "Cache de páginas, código e GPU. Senhas, histórico e cookies ficam."));
    expect(r.name).toBe("Google Chrome");
    expect(r.description).toBe("Page, code and GPU cache. Passwords, history and cookies stay.");
  });

  it("devolve o texto do backend em português sem mexer", () => {
    const r = ruleText("pt", rule("user_temp", "Temporários do usuário", "Original"));
    expect(r).toEqual({ name: "Temporários do usuário", description: "Original" });
  });

  it("usa o texto do backend para regra desconhecida", () => {
    expect(ruleText("en", rule("nova_regra", "Nova", "Desc"))).toEqual({ name: "Nova", description: "Desc" });
  });

  it("traduz os avisos conhecidos e mantém os desconhecidos", () => {
    expect(noteText("en", "Feche o navegador para limpar tudo")).toBe("Close the browser to clean everything");
    expect(noteText("en", "Feche o aplicativo para limpar tudo")).toBe("Close the app to clean everything");
    expect(noteText("en", "Outro aviso")).toBe("Outro aviso");
    expect(noteText("pt", "Feche o navegador para limpar tudo")).toBe("Feche o navegador para limpar tudo");
  });
});
