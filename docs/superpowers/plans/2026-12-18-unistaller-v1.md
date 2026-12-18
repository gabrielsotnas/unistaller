# Unistaller v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A dark, violet-accented Windows uninstaller + optimizer (programs, leftovers with undo, cleaner, disk optimization, startup manager).

**Architecture:** Tauri 2 app in `app/`. Rust engine in `src-tauri/src/` split by responsibility; every Tauri command is a thin async wrapper that runs blocking work in `tauri::async_runtime::spawn_blocking`. React UI in `src/`, one file per screen, shared tokens in `src/theme.css`.

**Tech Stack:** Tauri 2, Rust 2021 (winreg 0.55, sysinfo 0.37, walkdir, rayon, chrono, dirs, windows 0.61), React 19, TypeScript, Vite, lucide-react.

**Spec:** `docs/superpowers/specs/2026-12-18-unistaller-v1-design.md`

## Global Constraints

- All UI copy in Portuguese (pt-BR); numbers formatted with `Intl.NumberFormat('pt-BR')`.
- Colors exactly as the spec's Visual direction; red only on removing controls.
- No network calls from app or UI. No web fonts.
- Nothing deleted outright from leftovers: always through quarantine.
- PowerShell / sc / reg calls are spawned with `CREATE_NO_WINDOW` (0x08000000).
- Release build: `requireAdministrator`. Debug: no elevation, banner "Executando sem administrador".
- Ask Gabriel before pushing to GitHub or creating a repo.

## Review Focus

1. An app whose `InstallLocation` is a root (`C:\Program Files`, a drive root, the user profile) → never offered as a leftover (veto). Test in Task 2.
2. User cancels the vendor uninstaller → app still installed; wizard says so and does not scan as if removed. Test in Task 4 (`still_installed` true when key exists).
3. Locked files during cleaning (browser open, thumbcache in use) → skipped and counted, never abort the rule. Test in Task 7.
4. Quarantine source on a different volume than `%LOCALAPPDATA%` → copy + delete fallback, restore still works. Test in Task 5.
5. HKLM writes without admin (startup toggle, leftovers) → clear Portuguese error, no panic. Covered by `Result<_, String>` everywhere; check in Task 9.

---

### Task 1: Shell — rename, admin manifest, helpers, themed layout

**Files:**
- Modify: `src-tauri/src/main.rs`, `src-tauri/build.rs`, `src-tauri/tauri.conf.json`, `package.json`, `index.html`
- Create: `src-tauri/admin.manifest`, `src-tauri/src/util.rs`, `src/theme.css`, `src/App.tsx`, `src/api.ts`, `src/format.ts`
- Delete: `src/App.css`, `src/assets/react.svg`

**Interfaces:**
- Produces (Rust, `util.rs`): `hidden(program: &str) -> Command`, `powershell(script: &str) -> Result<String, String>`, `is_admin() -> bool`, `data_dir() -> PathBuf` (`%LOCALAPPDATA%\Unistaller`, created), `dir_size(path: &Path) -> u64`.
- Produces (command): `system_info() -> { isAdmin: bool }`.
- Produces (TS): `api.ts` typed `invoke` wrappers; `format.ts` `bytes(n: number): string` ("1,8 GB"), `date(yyyymmdd: string): string` ("14/09/2026").

- [ ] Step 1: `build.rs` passes `admin.manifest` (requireAdministrator + Common-Controls v6) only when `PROFILE == "release"`.
- [ ] Step 2: Window 1280×800, min 1040×680, title "Unistaller", dark background `#0e0f13`.
- [ ] Step 3: Sidebar with Programas, Limpeza, Disco, Inicialização, Histórico; disk-C bar in footer.
- [ ] Step 4: Verify: `cargo check` in `src-tauri` and `npm run build` both succeed.
- [ ] Step 5: Commit "shell: themed layout and helpers".

### Task 2: Leftover scoring engine (pure, TDD)

**Files:** Create `src-tauri/src/score.rs` (tests in-module).

**Interfaces:**
- Produces: `compact(s: &str) -> String` (lowercase alphanumerics only, version numbers and arch tags `x64 x86 64-bit 32-bit` removed); `publisher_key(p: &str) -> String` (compact without `inc corp corporation ltd llc gmbh software co`); `name_match(app_name: &str, candidate: &str) -> f32` (1.0 exact compact, 0.6 containment with len ≥ 4, 0.45 first significant token equal, else 0); `is_vetoed(path: &str) -> bool`; `combine(signals: &[f32]) -> f32` (noisy-OR `1 - Π(1 - s)`); `PRESELECT: u8 = 75`.

- [ ] Step 1: Tests:
```rust
assert_eq!(compact("7-Zip 24.09 (x64)"), "7zip");
assert_eq!(publisher_key("Valve Corporation"), "valve");
assert_eq!(name_match("Adobe Acrobat Reader", "Adobe Acrobat Reader"), 1.0);
assert!(name_match("Discord", "discord") == 1.0);
assert!(name_match("OBS Studio", "obs-studio") >= 0.6);
assert_eq!(name_match("Steam", "Microsoft"), 0.0);
assert!(is_vetoed(r"C:\Program Files"));
assert!(is_vetoed(r"C:\"));
assert!(is_vetoed(r"C:\Windows\System32\foo"));
assert!(is_vetoed(r"HKLM\SOFTWARE\Microsoft"));
assert!(is_vetoed(r"HKCU\Software\Classes"));
assert!(!is_vetoed(r"C:\Program Files\Steam"));
assert!((combine(&[0.5, 0.5]) - 0.75).abs() < 1e-6);
```
- [ ] Step 2: `cargo test score` fails; implement; passes.
- [ ] Step 3: Commit "engine: leftover scoring".

### Task 3: Installed apps and icons

**Files:** Create `src-tauri/src/apps.rs`, `src-tauri/src/icons.rs`; modify `lib.rs`.

**Interfaces:**
- Produces: `struct App { id, name, publisher: Option<String>, version: Option<String>, install_date: Option<String>, size_bytes: Option<u64>, install_location: Option<String>, uninstall_string: Option<String>, quiet_uninstall_string: Option<String>, display_icon: Option<String>, kind: "win32" | "store", registry_key: Option<String>, package_full_name: Option<String> }` (serde camelCase). `list_apps() -> Vec<App>`; state `AppCache(Mutex<HashMap<String, App>>)`.
- Commands: `list_apps`, `get_icons(ids: Vec<String>) -> HashMap<String, String>` (PNG data URLs, cached in `data_dir/icons.json` by path).
- Rules: skip `SystemComponent=1`, `ParentKeyName`, `ReleaseType` Update/Hotfix/Security Update, missing name or uninstall string; dedupe on compact(name)+version. Store via `Get-AppxPackage` excluding frameworks, non-Store signatures; display name from manifest when not `ms-resource:`.
- [ ] Step 1: `cargo test apps::` unit test on `parse_display_icon("\"C:\\x\\a.exe\",0") == "C:\\x\\a.exe"`.
- [ ] Step 2: Manual check: `list_apps` returns > 20 apps on this PC.
- [ ] Step 3: Commit.

### Task 4: Uninstall runner

**Files:** Create `src-tauri/src/uninstall.rs`.

**Interfaces:**
- Produces: `build_command(app: &App, silent: bool) -> Option<String>`; `run(app: &App, silent: bool) -> Result<UninstallResult, String>`; `UninstallResult { exit_code: Option<i32>, still_installed: bool }`.
- Silent rules: `QuietUninstallString` if present; MSI GUID → `MsiExec.exe /X{GUID} /qn /norestart`; `unins*.exe` (Inno) → `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART`; other `uninst*.exe` (NSIS) → `/S`. Non-silent MSI → `/X{GUID}` (no /I).
- Waiting: spawn `cmd /S /C "<cmd>"`, then poll every 750 ms with sysinfo until no descendant of the child and no process started after launch whose exe is under `%TEMP%` or named `Au_.exe`, `Un_A.exe`, `_iu14D2N.tmp`, `unins*`; stop after 2 empty polls or 30 min. Store apps: `Remove-AppxPackage`.
- [ ] Step 1: Tests on `build_command` for the four silent cases and MSI non-silent.
- [ ] Step 2: Test: `still_installed` derived from registry-key existence (`key_exists` helper).
- [ ] Step 3: Commit.

### Task 5: Leftover scan and quarantine

**Files:** Create `src-tauri/src/leftovers.rs`, `src-tauri/src/quarantine.rs`.

**Interfaces:**
- Produces: `Leftover { id, kind: "folder"|"file"|"key"|"value", path, value_name: Option<String>, size_bytes: u64, confidence: u8, reasons: Vec<String>, selected: bool }`; `scan(app: &App, others: &[App]) -> Vec<Leftover>`.
- Locations: install folder (0.98 "Pasta de instalação do programa"), Program Files (both), ProgramData, %APPDATA%, %LOCALAPPDATA%, LocalLow, Start Menu Programs (user + common) — direct children and children of a publisher-named folder; registry `HKCU\Software`, `HKLM\SOFTWARE`, `HKLM\SOFTWARE\WOW6432Node` (same pattern); leftover Uninstall key (0.9); Run values whose data contains the install folder (0.9). Sibling claim (another app's name_match ≥ same strength, or path is ancestor of another app's install folder) → ×0.5 + reason "Também combina com {other}", never preselected.
- Quarantine: `quarantine(app_name: &str, items: &[Leftover]) -> Result<OpSummary, String>`; `list_ops() -> Vec<OpSummary>`; `restore(op_id) -> Result<(), String>`; `purge(op_id) -> Result<(), String>`. Manifest `quarantine/<op>/manifest.json` with `{ id, appName, date (RFC3339), items: [{kind, original, stored, valueName, valueType, valueData}], totalBytes }`. Folders/files: `rename`, fallback copy + remove. Keys: `reg export <key> <file>.reg /y /reg:64` then `reg delete <key> /f /reg:64`; restore with `reg import`. Values: raw bytes + type saved and re-set on restore.
- [ ] Step 1: Tests with `tempfile` dir: quarantine a folder then restore; original content identical.
- [ ] Step 2: Test cross-volume fallback by forcing `copy_then_remove` path.
- [ ] Step 3: Commit.

### Task 6: Programas and Histórico screens

**Files:** Create `src/screens/Programs.tsx`, `src/screens/UninstallPanel.tsx`, `src/screens/History.tsx`.
- Table (name+publisher, tipo, instalado em, tamanho), search, chips Todos/Win32/Store, sort by size/name/date, selection checkboxes → "Desinstalar N" batch (silent sequence, then one combined leftover review).
- Side panel wizard with 4-step bar exactly like `design/design-violet.png`; leftovers list with confidence colors (≥75 green, 40–74 amber, else faint) and reasons; footer "Tudo vai para a quarentena e pode ser desfeito."
- History: ops with date, app, size, "Restaurar" and red "Excluir de vez" (confirm dialog).
- [ ] Verify with `npm run tauri dev`: list loads with icons; uninstall a small test app end-to-end; restore it from Histórico.
- [ ] Commit.

### Task 7: Limpeza

**Files:** Create `src-tauri/src/cleaner.rs`, `src/screens/Cleaner.tsx`.

**Interfaces:**
- `CleanRule { id, name, description, category: "Sistema"|"Navegadores"|"Aplicativos", requires_admin: bool, size_bytes: u64, files: u64, note: Option<String> }`; `scan() -> Vec<CleanRule>` (only rules with an existing target, measured in parallel); `clean(ids: Vec<String>) -> CleanResult { freed_bytes, removed_files, skipped_files }`; `clean_dir(dir: &Path) -> (u64, u64, u64)` deletes contents, keeps root.
- Windows Update rule stops `wuauserv` and `bits` before and starts them after. Recycle bin via `SHQueryRecycleBinW` / `SHEmptyRecycleBinW(SHERB_NOCONFIRMATION|SHERB_NOPROGRESSUI|SHERB_NOSOUND)`. Browser rule note "Feche o navegador para limpar tudo" when its process is running.
- [ ] Step 1: Test `clean_dir` on tempdir with a file held open (locked via `share_mode(0)`) → that file skipped, others removed, root kept.
- [ ] Step 2: Screen: total at top, grouped checklist with sizes, "Limpar X GB" primary violet button (cleaning temp is not destructive of user data → violet, not red), result toast.
- [ ] Commit.

### Task 8: Disco

**Files:** Create `src-tauri/src/disk.rs`, `src/screens/Disk.tsx`.
- `Drive { letter, label, fs, size, free, media: "SSD"|"HDD"|"Unknown", health }` via `Get-Volume` + `Get-Partition` + `Get-PhysicalDisk`; `analyze(letter) -> u32` fragmentation % via `Win32_Volume.DefragAnalysis` (HDD only); `optimize(letter, media)`: SSD `Optimize-Volume -ReTrim`, HDD `-Defrag`, Unknown default.
- Card per drive: usage bar, media badge, button "Otimizar (TRIM)" or "Desfragmentar", explanation line for SSD.
- [ ] Verify on this PC; commit.

### Task 9: Inicialização

**Files:** Create `src-tauri/src/startup.rs`, `src/screens/Startup.tsx`.
- Sources and their StartupApproved keys: HKCU Run ↔ `HKCU\...\StartupApproved\Run`; HKLM Run ↔ `HKLM\...\StartupApproved\Run`; HKLM WOW6432Node Run ↔ `...\Run32`; user/common Startup folders ↔ `...\StartupFolder`.
- `is_enabled(bytes: Option<&[u8]>) -> bool` (None or even first byte → enabled); `approved_bytes(enabled: bool, now: FILETIME) -> [u8; 12]` (`02` + zeros / `03` + 3 zeros + FILETIME).
- [ ] Step 1: Tests for `is_enabled` (None, `[2,..]`, `[3,..]`, `[6,..]`, `[7,..]`) and `approved_bytes`.
- [ ] Step 2: Toggle list with switch; "Arquivo não encontrado" badge; HKLM toggle without admin returns "Precisa de administrador".
- [ ] Commit.

### Task 10: Release build and end-to-end check

- [ ] `npm run tauri build`; installer in `src-tauri/target/release/bundle/`.
- [ ] Run the release exe (UAC prompt), click through every screen; screenshot each for Gabriel.
- [ ] ECC code review (Rust + TS) on the whole branch; fix findings.
- [ ] Commit; ask Gabriel before any push.
