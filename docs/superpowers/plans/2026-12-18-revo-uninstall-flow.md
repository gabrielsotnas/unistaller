# Desinstalação estilo Revo: plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Checkboxes track steps.

**Goal:** ponto de restauração opcional antes de desinstalar e revisão das sobras agrupada em Registro / Pastas e arquivos.
**Architecture:** comando Rust `create_restore_point` (PowerShell `Checkpoint-Computer`), lógica pura de grupos em `src/leftovers.ts`, telas `UninstallPanel` e `BatchDialog` usam os dois.
**Tech Stack:** Tauri 2, Rust, React 19, vitest.
**Spec:** `docs/superpowers/specs/2026-12-18-revo-uninstall-flow-design.md`

## Global Constraints
- Nada vindo da interface vai cru ao PowerShell: só o id do app; descrição = nome filtrado para `[A-Za-z0-9 À-ÿ.\-_()+]`, máx. 64 chars, prefixo "Unistaller: ".
- Não alterar configurações do Windows (frequência de pontos).
- Não mexer em `theme.css` nem na tela de Configurações (outra thread).

## Review Focus
1. Nome de programa com aspas/`;`/`$()` → descrição saneada (teste Rust `description_strips_shell_chars`).
2. Restauração do Sistema desligada → erro amigável e opção "Continuar sem ponto" (verificação manual na UI mockada).
3. Ponto criado nas últimas 24h → status `recent`, desinstalação segue (teste `parse_recent`).
4. Grupo vazio (ex.: só registro) → o grupo vazio não aparece (teste `omits empty groups`).
5. "Marcar todos" com itens de baixa confiança ocultos → só os visíveis mudam (teste `setGroup affects only visible`).

### Task 1: lógica de grupos (`src/leftovers.ts`, `src/leftovers.test.ts`)
**Produces:** `type GroupKey = "registry" | "files"`; `groupLeftovers(items: Leftover[], showAll: boolean): { key: GroupKey; items: Leftover[]; selected: number; bytes: number }[]` (ordem registry, files; omite vazios; oculta confiança < 40 se !showAll); `setGroup(items, key, on, showAll): Leftover[]` (imutável).
- [ ] testes: agrupa key/value em registry e folder/file em files; omite grupo vazio; filtro de confiança; contagem/bytes; setGroup só visíveis do grupo.
- [ ] ver falhar (`npm test`), implementar, ver passar, commit.

### Task 2: backend (`src-tauri/src/restore.rs`, `lib.rs`, `types.rs`)
**Produces:** `RestorePoint { status: String /* "created"|"recent" */, date: Option<String> }`; comando `create_restore_point(id: String) -> Result<RestorePoint, String>`; `restore::description(name: &str) -> String`; `restore::parse(out: &str) -> Result<RestorePoint, String>` (linha `created|<data>` ou `recent|<data>`).
- [ ] testes Rust `description_strips_shell_chars`, `description_truncates`, `parse_created`, `parse_recent`, `parse_garbage_errs` (cargo test exige elevação: rodar só `cargo check` e dizer isso).
- [ ] implementar; `cargo check` limpo; commit.

### Task 3: interface
**Consumes:** Task 1 e 2. `api.createRestorePoint(appId) -> Promise<RestorePoint>`.
- [ ] UninstallPanel: switch "Criar ponto de restauração antes" (ligado); passo "restore" com spinner; aviso `recent`; erro → "Continuar sem ponto" / "Cancelar"; revisão por grupos com cabeçalho (ícone, nome, N itens, tamanho, marcar/desmarcar todos).
- [ ] BatchDialog: switch igual, um ponto antes do primeiro; erro → para e pergunta.
- [ ] `npm test`, `tsc`, build, conferir no navegador com mock (inclui grupo vazio e erro); commit.
