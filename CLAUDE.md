# Unistaller

Desinstalador para Windows (Tauri 2 + Rust no backend, React + TypeScript no frontend). Roda como administrador e apaga arquivos e chaves de registro: um erro aqui custa caro.

## Forma de trabalhar (obrigatória, pedido do Gabriel)

Use sempre as ferramentas Superpowers e ECC. Não pule etapas por achar a mudança simples.

1. **Antes de codar uma funcionalidade:** `superpowers:brainstorming` para levantar os casos de interação e de borda (ex.: como um filtro afeta os outros).
2. **Ao codar:** `superpowers:test-driven-development`. O teste é escrito antes e precisa falhar antes do código existir. Bugs ganham um teste que os reproduz.
3. **Antes de dizer que terminou:** `superpowers:verification-before-completion` e `ecc:code-review`. Em código que toca arquivos, registro, processos ou comandos de shell, rode também `ecc:security-review`.
4. **Verifique de verdade:**
   - `npm test` (vitest) e `npx tsc --noEmit` para o frontend.
   - `cargo check` e `cargo test` em `src-tauri` para o backend (os testes da biblioteca rodam sem elevação; se algum dia pedirem administrador, diga ao usuário que não rodaram).
   - Mudança visual: abra o build no navegador com dados de exemplo e confira, inclusive combinações (filtros juntos, listas longas com rolagem).
5. **Relate com honestidade** o que foi testado e o que não foi.
6. **Build e entrega (pedido do Gabriel):**
   - Antes de `npx tauri build`, feche o Unistaller se estiver aberto (o exe em uso bloqueia o build com "Acesso negado"). Não desvie o build para outra pasta.
   - O instalador sai em `src-tauri\target\release\bundle\nsis\`.
   - Ao terminar, instale a versão nova (`/S`) e abra o app para o Gabriel usar. Faça isso pelo terminal real dele (`run_in_terminal`), porque o `%LOCALAPPDATA%` visto pelo agente é uma cópia privada do app e o exe instalado ali não aparece. Confirme com `Get-Process unistaller` e a data do exe.

## Definição de pronto

Uma entrega de código só está pronta quando cada item abaixo foi feito. Os detalhes de cada etapa estão em "Forma de trabalhar".

1. Planejamento: `superpowers:brainstorming` e `superpowers:writing-plans` antes de criar uma função.
2. TDD: `superpowers:test-driven-development`, com testes das interações entre partes (ex.: filtros que dependem uns dos outros).
3. Revisão de código: `ecc:code-review`.
4. Revisão de segurança: `ecc:security-review` antes de qualquer release e em toda mudança que apaga arquivos, mexe no registro ou roda como administrador.
5. Verificação: `superpowers:verification-before-completion` antes de dizer que terminou.
6. Build e instalação: Unistaller fechado antes de compilar, instalador gerado em `app\src-tauri\target\release\bundle\nsis\` (nunca em outra pasta), versão nova instalada e aberta para o Gabriel testar.
7. Publicação: perguntar ao Gabriel antes de enviar ao GitHub ou publicar release.

**Relatório final de toda entrega:** uma linha por item acima, marcada como feito ou não feito, e o motivo de cada um não feito. Exemplo:

```
1. Planejamento: feito
2. TDD: feito (12 testes novos, incluindo filtro + busca juntos)
3. Revisão de código: feito, sem achados
4. Revisão de segurança: não feito (mudança só visual, não toca arquivos nem registro)
5. Verificação: feito (npm test, tsc, cargo test)
6. Build e instalação: feito (0.2.1 instalada e aberta)
7. Publicação: aguardando o OK do Gabriel
```

## Regras do código

- A lógica pura (filtros, regras) fica em módulos testáveis como `src/filters.ts`, não dentro dos componentes React.
- Opções de listas têm ordem explícita em arrays. Nunca derive a ordem de `Object.keys` de um objeto com chaves numéricas.
- O backend nunca aceita caminhos arbitrários vindos da interface para apagar ou mover. Remoção de sobras usa só os ids da última busca feita no backend (`LeftoverCache`), e `quarantine` recusa locais protegidos (`score::is_vetoed`).
- Nada vai para o GitHub (push ou release) sem o pedido do Gabriel.
