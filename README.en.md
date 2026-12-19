<div align="center">

<img src="docs/logo.png" width="104" alt="Unistaller" />

# Unistaller

**Uninstall for real. No leftovers, no surprises.**

A free and open-source alternative to Revo Uninstaller for Windows 10 and 11.

[Português](README.md) · English

[![Release](https://img.shields.io/github/v/release/gabrielsotnas/unistaller?style=for-the-badge&color=8b5cf6)](https://github.com/gabrielsotnas/unistaller/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/gabrielsotnas/unistaller/total?style=for-the-badge&color=46c487)](https://github.com/gabrielsotnas/unistaller/releases)
[![MIT License](https://img.shields.io/badge/license-MIT-e6b450?style=for-the-badge)](LICENSE)
[![Windows 10 | 11](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4?style=for-the-badge&logo=windows11&logoColor=white)](#-install)
[![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB?style=for-the-badge&logo=tauri&logoColor=white)](https://tauri.app)

<a href="https://github.com/gabrielsotnas/unistaller/releases/latest"><img src="https://img.shields.io/badge/%E2%AC%87%EF%B8%8F%20%20Download%20for%20Windows-8b5cf6?style=for-the-badge" height="44" alt="Download for Windows" /></a>

<br/><br/>

<img src="docs/screenshots/programs-en.jpg" width="880" alt="Unistaller programs screen" />

</div>

---

## ✨ Highlights

<table>
<tr>
<td width="33%" valign="top">

### 🛟 Restore point
Before uninstalling, it creates a Windows restore point (on by default). If anything goes wrong, the PC goes back to how it was.

</td>
<td width="33%" valign="top">

### 🔍 See what goes
Leftovers are shown as **Registry** and **Folders and files**, each with a confidence score and the reason. You pick item by item.

</td>
<td width="33%" valign="top">

### ↩️ Everything is undoable
Nothing is deleted outright: files go to quarantine and registry data is saved first. One click in History brings it all back.

</td>
</tr>
<tr>
<td valign="top">

### 🎛️ Smart filters
Type, size, date and publisher. Filters depend on each other: every option shows how many programs remain.

</td>
<td valign="top">

### 🧹 Cleanup and disk
18 cleanup rules with sizes measured first. TRIM on SSDs, defragmentation only on HDDs.

</td>
<td valign="top">

### 🔒 Private
No account, no telemetry, no network calls at all. Everything runs on your PC.

</td>
</tr>
</table>

## 🎨 Three themes, two languages

**Graphite**, **Light** and **Ocean**, in English or Portuguese. Switch in Settings: it applies at once and is saved.

<img src="docs/screenshots/temas.jpg" alt="Graphite, Light and Ocean themes" />

## 🧭 How an uninstall works

```
 1. Prepare           2. Uninstaller          3. Review leftovers           4. Done
 ─────────────        ────────────────        ─────────────────────         ─────────
 restore point        runs the program's      Registry          [x] [x] [ ]  all in
 (recommended)  ──▶   own uninstaller and ──▶ Folders and files [x] [x]  ──▶ quarantine,
                      waits for it to end     with score and reason         undoable
```

Unistaller waits until the uninstaller has really finished, including the copies NSIS and Inno relaunch from `%TEMP%`. It has a silent mode (MSI, Inno, NSIS), forced removal for broken uninstallers, and batch uninstall.

<details>
<summary><b>How leftovers are scored</b></summary>

<br/>

- Every item gets a 0–100% score and a reason, such as "The folder name matches the program".
- Only items above 75% come pre-checked.
- Items that also match another installed program are never pre-checked.
- System folders are on a veto list no score can override, and quarantine re-checks that list before moving anything.
- The backend only removes what it found itself in the last scan. The interface cannot ask it to delete an arbitrary path.

</details>

## 🖼️ Screens

| Leftovers (Light theme) | Settings |
|:---:|:---:|
| ![Leftovers](docs/screenshots/leftovers-en.jpg) | ![Settings](docs/screenshots/settings-en.jpg) |
| **Cleanup** | **Disk** |
| ![Cleanup](docs/screenshots/limpeza.jpg) | ![Disk](docs/screenshots/disco.jpg) |
| **Startup** | |
| ![Startup](docs/screenshots/inicializacao.jpg) | |

<sub>The cleanup, disk and startup shots still show the Portuguese interface.</sub>

## 📦 Install

1. Download `Unistaller_x.y.z_x64-setup.exe` from [Releases](https://github.com/gabrielsotnas/unistaller/releases/latest).
2. Run it. The app asks for administrator rights when it opens, because it needs them to remove leftovers in Program Files, clear Windows caches and optimize disks.

> [!NOTE]
> The installer is not code-signed yet, so Windows may show "unknown publisher". Click **More info → Run anyway**.

## 📝 What's new

See the [changelog](CHANGELOG.en.md).

## 🛠️ Build from source

Requirements: Windows 10/11, [Node.js](https://nodejs.org) 20+, stable [Rust](https://rustup.rs), and Visual Studio Build Tools with the "Desktop development with C++" workload.

```powershell
npm install
npm run tauri dev     # development mode
npm run tauri build   # installer in src-tauri/target/release/bundle/
```

Tests:

```powershell
npm test                          # interface (vitest)
cd src-tauri; cargo test --lib    # Rust engine
```

> [!TIP]
> If Windows Smart App Control is on, it blocks the binaries `cargo` builds and compilation fails with "os error 4551".

<details>
<summary><b>How it's built</b></summary>

<br/>

- [Tauri 2](https://tauri.app), with a React + TypeScript interface and a Rust engine (`winreg`, `sysinfo`, `walkdir`, `rayon`, `windows-rs`).
- Rust lives in `src-tauri/src/`, one module per job: `apps`, `uninstall`, `score`, `leftovers`, `quarantine`, `restore`, `cleaner`, `disk` and `startup`.
- Screens in `src/screens/`; pure, tested logic in modules such as `src/filters.ts` and `src/leftovers.ts`; text in `src/i18n.ts` and themes in `src/theme.css`.
- Designs in `docs/superpowers/specs/` and plans in `docs/superpowers/plans/` (in Portuguese).

Product ideas were studied from two open MIT-licensed projects, [Prune](https://github.com/jimman0I/prune) and [Raze](https://github.com/ethemdemirkaya/raze). Unistaller's code was written from scratch.

</details>

## ⚖️ License and notice

MIT. See [LICENSE](LICENSE).

<sub>Unistaller is an independent project. It is not affiliated with VS Revo Group or Revo Uninstaller and uses none of their code, text or images. "Revo Uninstaller" is a trademark of its owners and is named here only to say what this project compares to.</sub>
