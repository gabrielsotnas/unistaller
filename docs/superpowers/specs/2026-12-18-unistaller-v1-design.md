# Unistaller v1 — design

Agreed with Gabriel in the project thread on 2026-12-18.

## Product
A Windows 10/11 uninstaller and optimizer, alternative to Revo Uninstaller. Portuguese (pt-BR) UI. Dark theme. No telemetry, no network calls.

## Stack
Tauri 2 desktop app. UI: React 19 + TypeScript + Vite, lucide-react icons. Engine: Rust (winreg, sysinfo, walkdir, rayon, windows-rs). Release build requests administrator (requireAdministrator manifest); debug builds do not and show a banner when not elevated.

## Visual direction (approved: violet, `design/design-violet.png`)
- Graphite dark: window chrome `#0e0f13`, canvas `#0b0c10`, surface `#15161c`, surface-2 `#1b1d25`, line `#262833`, text `#ecedf2`, muted `#9a9cab`, faint `#6b6d7c`.
- One accent, violet `#8b5cf6` (soft fill `rgba(139,92,246,.14)`), for selection and primary actions.
- Red `#f0575c` only on controls that remove something. Green `#46c487` for done / high confidence, amber `#e6b450` for medium.
- Segoe UI Variable + Cascadia Mono for paths, tabular numerals. Sidebar on chrome, content on a raised canvas with 12px top-left radius. Radii 8px controls, 10–12px panels.

## Features
1. **Programas** — list Win32 (HKLM 64/32, HKCU Uninstall keys) and Microsoft Store apps with icon, publisher, version, install date, size; search and filter by type. Guided uninstall in a side panel, 4 steps: preparar → desinstalador original → revisar sobras → concluído. Silent mode for MSI / Inno / NSIS. Waits for the real end of the uninstaller (process tree + relaunched temp copies). Batch uninstall.
2. **Sobras (leftovers)** — after uninstall, scan files/folders, registry keys and Run entries. Each leftover has a confidence (0–100) and human reasons. Pre-selected only at ≥ 75. Hard veto list for system locations. Items claimed by another installed app are penalised and never pre-selected.
3. **Quarentena / Histórico** — nothing is deleted outright: files are moved to `%LOCALAPPDATA%\Unistaller\quarantine\<op>`, keys exported to `.reg` before delete, Run values saved byte-for-byte. One-click restore; permanent purge on request.
4. **Limpeza** — rules for user/Windows temp, Windows Update download cache, Delivery Optimization, error reports, crash dumps, thumbnail cache, INetCache, recycle bin, browser caches (Chrome, Edge, Brave, Opera, Firefox), GPU shader caches, Discord/Steam caches. Measures real size before cleaning; skips locked files and reports them.
5. **Disco** — fixed drives with size/free and media type. HDD → defragment; SSD → TRIM (never defragment an SSD); unknown → Windows default optimization. HDD fragmentation analysis.
6. **Inicialização** — Run keys (HKCU, HKLM, WOW6432Node) and Startup folders; enable/disable the way Task Manager does (StartupApproved values); flag entries whose target no longer exists.
