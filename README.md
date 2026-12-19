<div align="center">

<img src="docs/logo.png" width="104" alt="Unistaller" />

# Unistaller

**Desinstale de verdade. Sem sobras, sem sustos.**

Uma alternativa gratuita e de código aberto ao Revo Uninstaller para Windows 10 e 11.

Português · [English](README.en.md)

[![Versão](https://img.shields.io/github/v/release/gabrielsotnas/unistaller?style=for-the-badge&color=8b5cf6&label=vers%C3%A3o)](https://github.com/gabrielsotnas/unistaller/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/gabrielsotnas/unistaller/total?style=for-the-badge&color=46c487)](https://github.com/gabrielsotnas/unistaller/releases)
[![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-e6b450?style=for-the-badge)](LICENSE)
[![Windows 10 | 11](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4?style=for-the-badge&logo=windows11&logoColor=white)](#-instalar)
[![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB?style=for-the-badge&logo=tauri&logoColor=white)](https://tauri.app)

<a href="https://github.com/gabrielsotnas/unistaller/releases/latest"><img src="https://img.shields.io/badge/%E2%AC%87%EF%B8%8F%20%20Baixar%20para%20Windows-8b5cf6?style=for-the-badge" height="44" alt="Baixar para Windows" /></a>

<br/><br/>

<img src="docs/screenshots/programas.jpg" width="880" alt="Tela de programas do Unistaller" />

</div>

---

## ✨ Destaques

<table>
<tr>
<td width="33%" valign="top">

### 🛟 Ponto de restauração
Antes de desinstalar, cria um ponto de restauração do Windows (opção já ligada). Se algo der errado, o PC volta a como estava.

</td>
<td width="33%" valign="top">

### 🔍 Você vê o que sai
As sobras aparecem em **Registro** e **Pastas e arquivos**, cada uma com nota de confiança e o motivo. Você marca item por item.

</td>
<td width="33%" valign="top">

### ↩️ Tudo se desfaz
Nada é apagado direto: arquivos vão para a quarentena e o registro é salvo antes. Um clique no Histórico devolve tudo.

</td>
</tr>
<tr>
<td valign="top">

### 🎛️ Filtros inteligentes
Tipo, tamanho, data e editor. Os filtros conversam entre si: cada opção mostra quantos programas sobram.

</td>
<td valign="top">

### 🧹 Limpeza e disco
18 regras de limpeza com tamanho medido antes. TRIM no SSD, desfragmentação só no HD.

</td>
<td valign="top">

### 🔒 Privado
Sem conta, sem telemetria, sem nenhuma chamada de rede. Tudo roda no seu PC.

</td>
</tr>
</table>

## 🎨 Três temas, dois idiomas

**Grafite**, **Claro** e **Oceano**, em português ou inglês. Troque em Configurações: vale na hora e fica salvo.

<img src="docs/screenshots/temas.jpg" alt="Temas Grafite, Claro e Oceano" />

## 🧭 Como funciona a desinstalação

```
 1. Preparar          2. Desinstalador        3. Revisar sobras             4. Pronto
 ─────────────        ────────────────        ─────────────────────         ─────────
 ponto de             roda o desinstalador    Registro         [x] [x] [ ]  tudo na
 restauração    ──▶   do próprio programa ──▶ Pastas e arquivos [x] [x]  ──▶ quarentena,
 (recomendado)        e espera ele acabar     com nota e motivo             desfazível
```

O Unistaller espera o desinstalador terminar de verdade, inclusive as cópias que o NSIS e o Inno relançam a partir do `%TEMP%`. Tem modo silencioso (MSI, Inno, NSIS), remoção forçada para desinstaladores quebrados e desinstalação em lote.

<details>
<summary><b>Como as sobras são avaliadas</b></summary>

<br/>

- Cada item recebe uma nota de 0 a 100% e o motivo, por exemplo "O nome da pasta é igual ao do programa".
- Só vem pré-marcado o que passa de 75%.
- Itens que também combinam com outro programa instalado nunca vêm marcados.
- Pastas do sistema ficam numa lista de veto que nenhuma nota supera, e a quarentena confere essa lista de novo antes de mover.
- O backend só remove o que ele mesmo encontrou na última busca. A interface não consegue pedir para apagar um caminho qualquer.

</details>

## 🖼️ Telas

| Sobras (Registro e Pastas e arquivos) | Configurações |
|:---:|:---:|
| ![Sobras](docs/screenshots/sobras.jpg) | ![Configurações](docs/screenshots/configuracoes.jpg) |
| **Limpeza** | **Disco** |
| ![Limpeza](docs/screenshots/limpeza.jpg) | ![Disco](docs/screenshots/disco.jpg) |
| **Inicialização** | |
| ![Inicialização](docs/screenshots/inicializacao.jpg) | |

## 📦 Instalar

1. Baixe o `Unistaller_x.y.z_x64-setup.exe` em [Releases](https://github.com/gabrielsotnas/unistaller/releases/latest).
2. Execute. O app pede permissão de administrador ao abrir, porque precisa dela para remover sobras em Program Files, limpar caches do Windows e otimizar discos.

> [!NOTE]
> O instalador ainda não tem assinatura digital, então o Windows pode mostrar "editor desconhecido". Clique em **Mais informações → Executar assim mesmo**.

## 📝 Novidades

Veja o [histórico de versões](CHANGELOG.md).

## 🛠️ Compilar a partir do código

Requisitos: Windows 10/11, [Node.js](https://nodejs.org) 20+, [Rust](https://rustup.rs) estável e o Visual Studio Build Tools com a carga "Desenvolvimento para desktop com C++".

```powershell
npm install
npm run tauri dev     # modo de desenvolvimento
npm run tauri build   # instalador em src-tauri/target/release/bundle/
```

Testes:

```powershell
npm test                          # interface (vitest)
cd src-tauri; cargo test --lib    # motor em Rust
```

> [!TIP]
> Se o Controle Inteligente de Aplicativos do Windows estiver ligado, ele bloqueia os binários que o `cargo` gera e a compilação falha com "os error 4551".

<details>
<summary><b>Como é feito</b></summary>

<br/>

- [Tauri 2](https://tauri.app), com interface em React + TypeScript e motor em Rust (`winreg`, `sysinfo`, `walkdir`, `rayon`, `windows-rs`).
- Rust em `src-tauri/src/`, um módulo por responsabilidade: `apps`, `uninstall`, `score`, `leftovers`, `quarantine`, `restore`, `cleaner`, `disk` e `startup`.
- Telas em `src/screens/`; lógica pura e testada em módulos como `src/filters.ts` e `src/leftovers.ts`; textos em `src/i18n.ts` e temas em `src/theme.css`.
- Designs em `docs/superpowers/specs/` e planos em `docs/superpowers/plans/`.

Ideias de produto foram estudadas a partir de dois projetos abertos com licença MIT, [Prune](https://github.com/jimman0I/prune) e [Raze](https://github.com/ethemdemirkaya/raze). O código do Unistaller foi escrito do zero.

</details>

## ⚖️ Licença e aviso

MIT. Veja [LICENSE](LICENSE).

<sub>O Unistaller é um projeto independente. Não tem ligação com a VS Revo Group nem com o Revo Uninstaller, e não usa código, textos ou imagens deles. "Revo Uninstaller" é marca dos seus donos e aparece aqui só para dizer a que o projeto se compara.</sub>
