# Histórico de versões

Português · [English](CHANGELOG.en.md)

Todas as mudanças relevantes do Unistaller ficam aqui. O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e as versões seguem o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [0.2.0] — não lançada

### Novidades
- **Três temas: Grafite, Claro e Oceano.** Troque em Configurações, no fim do menu. A mudança vale na hora e fica salva.
- **Interface em inglês.** Português (padrão) ou English em Configurações, com datas e números no formato de cada idioma. Mensagens que vêm do Windows continuam em português.
- **Ponto de restauração antes de desinstalar**, como no Revo. A opção vem ligada. Se o Windows já tiver um ponto das últimas 24 horas (ele só cria um por dia), o app mostra a data e segue. Se a Restauração do Sistema estiver desligada, pergunta se você quer continuar sem ele. Na desinstalação em lote, um ponto só, antes do primeiro programa.
- **Revisão das sobras em dois grupos, "Registro" e "Pastas e arquivos"**, cada um com contagem, tamanho e marcar/desmarcar todos. Você vê exatamente o que vai sair antes de confirmar.
- **Filtros na lista de programas**: tipo (Win32 / Store), tamanho, data de instalação e editor, com ordem crescente ou decrescente em qualquer coluna.
- **Filtros que conversam entre si**: cada opção mostra quantos programas sobram com os outros filtros aplicados, e as que não têm nenhum ficam desativadas. Exemplo: com "Últimos 7 dias", um editor instalado há anos some da lista.
- A desinstalação em lote avisa quando há programas marcados que os filtros estão escondendo.

### Correções
- A lista de programas não rolava até o fim em algumas telas.
- "Últimos 7 dias" deixava de fora uma instalação feita exatamente 7 dias antes, dependendo da hora.

### Segurança
- O backend só remove itens que ele mesmo encontrou na última busca de sobras. A interface não consegue pedir a remoção de um caminho qualquer.
- A quarentena confere de novo a lista de locais protegidos do sistema antes de mover qualquer coisa.
- Política de segurança de conteúdo (CSP) ativada na janela do app.
- O nome do programa que vai para o PowerShell ao criar o ponto de restauração é filtrado: só letras, números e `.-_()+`.

## [0.1.0] — 2026-12-18

Primeira versão pública.

- Lista de programas Win32 (64 e 32 bits, máquina e usuário) e da Microsoft Store, com ícone, editor, data e tamanho.
- Desinstalação guiada em 4 passos, com modo silencioso (MSI, Inno, NSIS), remoção forçada e desinstalação em lote.
- Busca de sobras com nota de confiança e motivo para cada item, lista de veto de pastas do sistema e quarentena com desfazer no Histórico.
- Limpeza (18 regras), otimização de disco (TRIM no SSD, desfragmentação no HD) e gerenciador de inicialização.

[0.2.0]: https://github.com/gabrielsotnas/unistaller/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/gabrielsotnas/unistaller/releases/tag/v0.1.0
