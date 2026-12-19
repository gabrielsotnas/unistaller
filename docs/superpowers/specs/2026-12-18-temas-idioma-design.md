# Temas e idioma (design)

## Intenção
Gabriel quer alternar a aparência do app entre três temas e usar o app em inglês, escolhendo isso numa tela de Configurações.

## Objetivos
- Três temas: Grafite (atual), Claro e Oceano. Tokens desenhados no Open Design (projeto "Unistaller temas"; imagens em `docs/design/temas/`).
- Idiomas: Português (padrão) e English, com toda a interface traduzida, inclusive datas e números.
- Escolhas salvas entre aberturas do app e aplicadas antes do primeiro desenho (sem piscar o tema errado).

## Fora do escopo
- Traduzir mensagens geradas no backend Rust (erros do Windows, motivos de sobras). Ficam em português; exceções: nomes das regras de limpeza (mapeados por id no frontend) e a saúde do disco (mapeada por valor conhecido).
- Seguir o tema do Windows automaticamente.

## Abordagens consideradas
1. **Módulo próprio de i18n + `data-theme` no `<html>`** (escolhida): dicionários `pt`/`en` tipados (o TypeScript obriga o inglês a ter todas as chaves do português), um contexto React `useI18n()`, sem dependência nova.
2. i18next/react-i18next: maduro, mas traz dependências e chaves em string sem checagem de tipo.
3. Temas como arquivos CSS separados carregados sob demanda: mais complexo e sem ganho, já que os temas são só variáveis.

## Como fica
- `src/settings.ts`: lógica pura (tipos `ThemeId`, `Lang`, listas em ordem explícita, `loadSettings`/`saveSettings` com validação do que vem do `localStorage`, valor inválido cai no padrão).
- `src/i18n.ts`: dicionários e `t(lang, key, vars)`, formatadores de data/número por idioma.
- `src/theme.css`: tokens por `[data-theme="..."]`; cores fixas restantes (`#fff`, gradiente do logo, fundo do modal) viram tokens (`--on-accent`, `--logo-end`, `--overlay`).
- `main.tsx` aplica o tema salvo antes do `render`.
- Tela `Configurações` no fim do menu lateral.

## Deixado ao implementador
- Nomes exatos das chaves de tradução.
- Telas de Programas/desinstalação são traduzidas por último, coordenando com a thread que as altera.
