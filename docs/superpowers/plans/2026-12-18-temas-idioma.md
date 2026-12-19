# Temas e idioma Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tela de Configurações com troca entre 3 temas (Grafite, Claro, Oceano) e idioma (Português, English), salvos entre aberturas.

**Architecture:** Lógica pura em `src/settings.ts` e `src/i18n.ts` (testadas com vitest). Tema = atributo `data-theme` no `<html>` com tokens CSS por tema. Idioma = contexto React `I18nProvider`/`useI18n()` que expõe `t()` e formatadores.

**Tech Stack:** React 19, TypeScript, vitest, CSS custom properties. Sem dependências novas.

**Spec:** `docs/superpowers/specs/2026-12-18-temas-idioma-design.md`

## Global Constraints
- Ordem explícita em arrays: `THEMES = ["grafite","claro","oceano"]`, `LANGS = ["pt","en"]`.
- Padrões: tema `grafite`, idioma `pt`. Chave do localStorage: `unistaller.settings`.
- Tokens copiados 1:1 do Open Design (`docs/design/temas/`), incluindo `--logo-end`, `--overlay`, `--on-accent`.
- O dicionário `en` tem o tipo do `pt`: chave faltando é erro de compilação.
- Não tocar Rust de uninstall/leftovers/quarantine, nem README. Não commitar (outra thread integra).

## Review Focus
- localStorage com JSON quebrado ou valores desconhecidos → cai nos padrões sem erro (teste em Task 1).
- localStorage indisponível (exceção ao ler/gravar) → app abre com padrões (teste em Task 1).
- Placeholder `{n}` sem variável → texto fica com `{n}` visível em vez de quebrar (teste em Task 2).
- Plural (1 item / 2 itens) nos dois idiomas (teste em Task 2).
- Tema Claro: cores fixas brancas (`#fff`) em checkbox/switch/ícones ficam legíveis → trocadas por `var(--on-accent)` onde é sobre o acento (verificação visual Task 5).

---

### Task 1: settings.ts
**Files:** Create `src/settings.ts`, Test `src/settings.test.ts`
**Produces:** `type ThemeId = "grafite"|"claro"|"oceano"`, `type Lang = "pt"|"en"`, `THEMES: readonly ThemeId[]`, `LANGS: readonly Lang[]`, `interface Settings { theme: ThemeId; lang: Lang }`, `DEFAULT_SETTINGS`, `parseSettings(raw: string|null): Settings`, `loadSettings(storage?: Pick<Storage,"getItem">): Settings`, `saveSettings(s: Settings, storage?: Pick<Storage,"setItem">): void`, `applyTheme(theme: ThemeId, root?: HTMLElement): void`.
- [ ] Testes: `parseSettings(null)` → padrão; JSON inválido → padrão; `{"theme":"rosa","lang":"en"}` → `{theme:"grafite",lang:"en"}`; válido passa; `loadSettings` com storage que lança → padrão; `saveSettings` que lança não propaga; `applyTheme("claro", el)` põe `data-theme="claro"`.
- [ ] Rodar `npm test` → falha. Implementar. Rodar → passa.

### Task 2: i18n.ts
**Files:** Create `src/i18n.ts`, `src/i18n.test.ts`
**Produces:** `pt` (objeto de strings), `en: Record<keyof typeof pt, string>`, `type Key = keyof typeof pt`, `translate(lang: Lang, key: Key, vars?: Record<string, string|number>): string`, `plural(lang, n, oneKey, manyKey)`, `locale(lang): "pt-BR"|"en-US"`.
- [ ] Testes: `translate("en","nav.settings")==="Settings"`; vars `{n}` substituídas; var ausente mantém `{n}`; `plural("pt",1,...)` usa singular, `0` e `2` plural; todas as chaves de `en` são não vazias.
- [ ] Falha → implementar → passa.

### Task 3: format.ts por idioma
**Files:** Modify `src/format.ts`; Test `src/format.test.ts`
- [ ] Testes: `date("20240214","en")==="02/14/2024"`, `date("20240214")==="14/02/2024"` (pt padrão); `bytes(1932735283,"en")==="1.8 GB"` e pt `"1,8 GB"`.
- [ ] Adicionar parâmetro opcional `lang: Lang = "pt"` em `bytes`, `date`, `dateTime`.

### Task 4: Provider, tema na inicialização e tela Configurações
**Files:** Create `src/I18nProvider.tsx` (contexto `useI18n(): { lang, t, plural, fmt: { bytes, date, dateTime, num } , settings, update(s: Partial<Settings>) }`), `src/screens/Settings.tsx`; Modify `src/main.tsx` (aplica tema salvo antes do render), `src/App.tsx` (item "Configurações" no menu, textos via `t`).
- [ ] Settings: dois grupos de cartões selecionáveis (miniatura de cor por tema; PT/EN), `role="radiogroup"`.
- [ ] `npx tsc --noEmit` limpo.

### Task 5: Tokens dos temas
**Files:** Modify `src/theme.css`, CSS embutido de `Cleaner.tsx`, `Disk.tsx`, `Startup.tsx`, `programs.css`, `BatchDialog.tsx`
- [ ] `:root,[data-theme="grafite"]`, `[data-theme="claro"]`, `[data-theme="oceano"]` com os tokens do Open Design.
- [ ] `#fff` sobre acento → `var(--on-accent)`; `#3b2470` → `var(--logo-end)`; fundo do modal → `var(--overlay)`; `rgba(255,255,255,.0x)` e `#34364a`/`#33354a` → derivados de tokens (`color-mix`).
- [ ] Verificar no navegador (vite dev com api simulada) cada tema em Programas, Limpeza, Disco, Inicialização, Histórico, Configurações.

### Task 6: Tradução das telas
**Files:** Modify `components.tsx`, `Cleaner.tsx`, `Disk.tsx`, `Startup.tsx`, `History.tsx`; por último (coordenado com a outra thread) `Programs.tsx`, `UninstallPanel.tsx`, `BatchDialog.tsx` e o que a outra thread criou.
- [ ] Cleaner: nomes/descrições de grupos e regras por id via chaves; Disk: saúde mapeada (`Saudável`→`disk.health.ok` etc.).
- [ ] Teste: `en` contém as chaves de saúde e de cada grupo de limpeza.

### Task 7: Verificação e entrega
- [ ] `npm test`, `npx tsc --noEmit`, `cargo check`; ecc:code-review.
- [ ] Fechar app, `npx tauri build`, instalar `/S` pelo terminal do Gabriel, abrir, conferir `Get-Process unistaller`.

## Onde parou (2026-12-19, pausa para o Gabriel reiniciar o PC)
- Feito: Tasks 1-4 completas (settings, i18n, format, provider, tela Configurações, item no menu). Task 5: tokens dos 3 temas em theme.css; cores fixas trocadas em Cleaner e Disk. Task 6: Cleaner e Disk traduzidos (backendText.ts traduz regras/saúde/avisos do Rust, com teste).
- Falta: Startup.tsx e History.tsx (tradução + cores: st-ico #fff, st-pill, st-sw, st-menu → --menu-bg/--line-strong/--shadow); components.tsx (Loading "Carregando…"); depois Programs.tsx, UninstallPanel.tsx, BatchDialog.tsx, programs.css (outra thread terminou o fluxo Revo; conferir git status antes).
- Depois: verificação visual dos 3 temas, ecc:code-review, cargo check, build, instalar, abrir.
- Open Design: o daemon do app sobe numa porta dinâmica; o MCP espera 7456. Usei um proxy (scratchpad/od-proxy.mjs <porta>). Projeto "Unistaller temas".
