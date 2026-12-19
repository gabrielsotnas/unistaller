# Unistaller

Desinstalador para Windows (Tauri 2 + Rust no backend, React + TypeScript no frontend). Roda como administrador e apaga arquivos e chaves de registro: um erro aqui custa caro.

## Forma de trabalhar (obrigatória, pedido do Gabriel)

Use sempre as ferramentas Superpowers e ECC. Não pule etapas por achar a mudança simples.

1. **Antes de codar uma funcionalidade:** `superpowers:brainstorming` para levantar os casos de interação e de borda (ex.: como um filtro afeta os outros).
2. **Ao codar:** `superpowers:test-driven-development`. O teste é escrito antes e precisa falhar antes do código existir. Bugs ganham um teste que os reproduz.
3. **Antes de dizer que terminou:** `superpowers:verification-before-completion` e `ecc:code-review`. Em código que toca arquivos, registro, processos ou comandos de shell, rode também `ecc:security-review`.
4. **Verifique de verdade:**
   - `npm test` (vitest) e `npx tsc --noEmit` para o frontend.
   - `cargo check` em `src-tauri` para o backend. Os testes Rust (`cargo test`) exigem elevação, porque o executável pede administrador, e isso deve ser dito ao usuário quando não rodarem.
   - Mudança visual: abra o build no navegador com dados de exemplo e confira, inclusive combinações (filtros juntos, listas longas com rolagem).
5. **Relate com honestidade** o que foi testado e o que não foi.
6. **Build e entrega (pedido do Gabriel):**
   - Antes de `npx tauri build`, feche o Unistaller se estiver aberto (o exe em uso bloqueia o build com "Acesso negado"). Não desvie o build para outra pasta.
   - O instalador sai em `src-tauri\target\release\bundle\nsis\`.
   - Ao terminar, instale a versão nova (`/S`) e abra o app para o Gabriel usar. Faça isso pelo terminal real dele (`run_in_terminal`), porque o `%LOCALAPPDATA%` visto pelo agente é uma cópia privada do app e o exe instalado ali não aparece. Confirme com `Get-Process unistaller` e a data do exe.

## Regras do código

- A lógica pura (filtros, regras) fica em módulos testáveis como `src/filters.ts`, não dentro dos componentes React.
- Opções de listas têm ordem explícita em arrays. Nunca derive a ordem de `Object.keys` de um objeto com chaves numéricas.
- O backend nunca aceita caminhos arbitrários vindos da interface para apagar ou mover. Remoção de sobras usa só os ids da última busca feita no backend (`LeftoverCache`), e `quarantine` recusa locais protegidos (`score::is_vetoed`).
- Nada vai para o GitHub (push ou release) sem o pedido do Gabriel.
