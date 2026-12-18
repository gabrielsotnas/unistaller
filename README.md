# Unistaller

**Uma alternativa gratuita e de código aberto ao Revo Uninstaller, para Windows 10 e 11.**

Desinstala programas por completo, removendo também arquivos, pastas, chaves do registro e entradas de inicialização que ficam para trás. Também limpa o sistema, otimiza o disco e controla o que abre com o Windows, tudo numa interface escura e direta.

> O Unistaller é um projeto independente. Não tem nenhuma ligação com a VS Revo Group nem com o Revo Uninstaller, e não usa código, textos ou imagens deles. "Revo Uninstaller" é marca dos seus respectivos donos e aparece aqui só para dizer a que o projeto se compara.

![Programas](docs/screenshots/programas.jpg)

## O que ele faz

- **Programas.** Lista tudo o que está instalado: programas Win32 (64 e 32 bits, por máquina e por usuário) e apps da Microsoft Store, com ícone, editor, data e tamanho. Tem busca, filtros e desinstalação em lote.
- **Desinstalação guiada.** São 4 passos: preparar, rodar o desinstalador original, revisar as sobras e concluir. O app espera o desinstalador terminar de verdade, inclusive as cópias que o NSIS e o Inno relançam a partir do `%TEMP%`. Tem modo silencioso para MSI, Inno e NSIS, e remoção forçada para quando o desinstalador está quebrado.
- **Sobras com explicação.** Cada item encontrado vem com uma nota de confiança (0–100%) e o motivo, por exemplo "O nome da pasta é igual ao do programa". Só vem pré-marcado o que passa de 75%. Itens que também combinam com outro programa instalado nunca vêm marcados, e as pastas do sistema ficam numa lista de veto que nenhuma nota supera.
- **Tudo pode ser desfeito.** Nada é apagado direto. Arquivos vão para uma quarentena, chaves do registro são exportadas antes de sair, e valores são salvos byte a byte. Um clique no Histórico devolve tudo.
- **Limpeza.** São 18 regras: temporários, cache do Windows Update, relatórios de erro, miniaturas, caches de navegadores, de shaders da placa de vídeo e de apps como Discord e Steam, além da Lixeira. O tamanho mostrado é medido de verdade antes de limpar, e arquivos em uso são pulados.
- **Disco.** Detecta se cada unidade é SSD ou HD. No SSD faz TRIM, porque desfragmentar SSD só gasta a vida útil dele. No HD, analisa e desfragmenta.
- **Inicialização.** Liga e desliga o que abre com o Windows, do mesmo jeito que o Gerenciador de Tarefas faz, e avisa quando o arquivo de um item não existe mais.

| Sobras | Limpeza |
|---|---|
| ![Sobras](docs/screenshots/sobras.jpg) | ![Limpeza](docs/screenshots/limpeza.jpg) |
| **Disco** | **Inicialização** |
| ![Disco](docs/screenshots/disco.jpg) | ![Inicialização](docs/screenshots/inicializacao.jpg) |

## Privacidade

Sem conta, sem telemetria e sem nenhuma chamada de rede. Tudo roda no seu PC.

## Instalar

Baixe o `Unistaller_x.y.z_x64-setup.exe` em Releases e execute. O app pede permissão de administrador ao abrir, porque precisa dela para remover sobras em Program Files, limpar caches do Windows e otimizar discos.

Como o instalador ainda não tem assinatura digital, o Windows pode mostrar o aviso "editor desconhecido". Nesse caso, clique em **Mais informações → Executar assim mesmo**.

## Compilar a partir do código

Requisitos: Windows 10/11, [Node.js](https://nodejs.org) 20+, [Rust](https://rustup.rs) estável e o Visual Studio Build Tools com a carga "Desenvolvimento para desktop com C++".

```powershell
npm install
npm run tauri dev     # modo de desenvolvimento
npm run tauri build   # instalador em src-tauri/target/release/bundle/
```

Testes do motor:

```powershell
cd src-tauri
cargo test --lib
```

> Se o Controle Inteligente de Aplicativos do Windows estiver ligado, ele bloqueia os binários que o `cargo` gera e a compilação falha com "os error 4551".

## Como é feito

- [Tauri 2](https://tauri.app), com interface em React + TypeScript e motor em Rust (`winreg`, `sysinfo`, `walkdir`, `rayon`, `windows-rs`).
- O código Rust fica em `src-tauri/src/`, com um módulo por responsabilidade: `apps`, `uninstall`, `score`, `leftovers`, `quarantine`, `cleaner`, `disk` e `startup`.
- As telas ficam em `src/screens/`, e as cores e componentes em `src/theme.css`.
- O design está em `docs/superpowers/specs/` e o plano de implementação em `docs/superpowers/plans/`.

Ideias de produto foram estudadas a partir de dois projetos abertos com licença MIT, [Prune](https://github.com/jimman0I/prune) e [Raze](https://github.com/ethemdemirkaya/raze). O código do Unistaller foi escrito do zero.

## Licença

MIT. Veja [LICENSE](LICENSE).
