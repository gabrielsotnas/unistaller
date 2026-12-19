# Desinstalação estilo Revo (design curto)

**Por quê:** o Gabriel quer, como no Revo, uma recuperação antes de desinstalar e ver exatamente o que sai do registro e das pastas antes de confirmar.

**Metas:** ponto de restauração opcional (ligado por padrão) antes do desinstalador; revisão das sobras separada em "Registro" e "Pastas e arquivos", com contagem, tamanho e marcar/desmarcar todos por grupo.
**Não metas:** backup completo do registro (a quarentena já guarda cada chave/valor removido); mudar o motor de busca de sobras.
**Anti-meta:** mexer em configuração do Windows sem pedir (ex.: forçar a frequência de pontos de restauração).

## Abordagens
1. **PowerShell `Checkpoint-Computer` (escolhida):** já usamos `util::powershell`; detecta "já existe um nas últimas 24h" comparando o último ponto antes e depois.
2. API `SRSetRestorePointW` (srclient.dll) via FFI: sem PowerShell, mas mais código unsafe e o mesmo limite de 24h.
3. Mudar `SystemRestorePointCreationFrequency` para sempre criar: rejeitada (altera o sistema sem pedir).

## Regras
- Comando `create_restore_point(id)` recebe só o id do app; a descrição vem do nome em cache, filtrada para letras, números, espaço e `.-_()+` e cortada em 64 caracteres (nada da interface vai cru para o PowerShell).
- Resultado: `created` (com data) ou `recent` (data do último ponto). Falha (Restauração desligada etc.) volta como erro amigável; a interface oferece "Continuar sem ponto" ou "Cancelar".
- Lote: um ponto antes do primeiro programa, opção ligada por padrão.
- Agrupamento das sobras é lógica pura em `src/leftovers.ts` (testada): grupos `registry` (key, value) e `files` (folder, file), respeitando o filtro de baixa confiança; marcar todos atua só nos itens visíveis do grupo.
