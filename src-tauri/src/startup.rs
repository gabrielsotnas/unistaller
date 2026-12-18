//! Startup entries (Run keys, Startup folders) and StartupApproved toggling. Task 9 of the plan.
//!
//! Windows keeps the on/off state of each entry apart from the entry itself, in
//! `...\Explorer\StartupApproved\{Run,Run32,StartupFolder}` (the same switch Task Manager flips).
//! Disabling never deletes the entry: it only writes that 12-byte flag, so it is fully reversible.
use crate::types::StartupItem;
use std::io;
use std::path::{Path, PathBuf};
use winreg::enums::*;
use winreg::{RegKey, RegValue};

const RUN: &str = r"SOFTWARE\Microsoft\Windows\CurrentVersion\Run";
const RUN32: &str = r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run";
const APPROVED: &str = r"SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved";
const STARTUP_SUBDIR: &str = r"Microsoft\Windows\Start Menu\Programs\Startup";

/// Where an entry lives. Its id prefix is stable: ids are `"<prefix>|<value or file name>"`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Source {
    UserRun,
    MachineRun,
    MachineRun32,
    UserFolder,
    CommonFolder,
}

const ALL: [Source; 5] = [Source::UserRun, Source::MachineRun, Source::MachineRun32, Source::UserFolder, Source::CommonFolder];

impl Source {
    fn prefix(self) -> &'static str {
        match self {
            Source::UserRun => "hkcu",
            Source::MachineRun => "hklm",
            Source::MachineRun32 => "hklm32",
            Source::UserFolder => "userfolder",
            Source::CommonFolder => "commonfolder",
        }
    }
    fn from_prefix(p: &str) -> Option<Source> {
        ALL.into_iter().find(|s| s.prefix() == p)
    }
    fn label(self) -> &'static str {
        match self {
            Source::UserRun => "Registro (usuário)",
            Source::MachineRun => "Registro (todos os usuários)",
            Source::MachineRun32 => "Registro 32 bits (todos os usuários)",
            Source::UserFolder => "Pasta Inicializar (usuário)",
            Source::CommonFolder => "Pasta Inicializar (todos os usuários)",
        }
    }
    fn is_machine(self) -> bool {
        matches!(self, Source::MachineRun | Source::MachineRun32 | Source::CommonFolder)
    }
    fn is_folder(self) -> bool {
        matches!(self, Source::UserFolder | Source::CommonFolder)
    }
    fn hive(self) -> RegKey {
        RegKey::predef(if self.is_machine() { HKEY_LOCAL_MACHINE } else { HKEY_CURRENT_USER })
    }
    /// Subkey under `StartupApproved` that holds this source's flags.
    fn approved_subkey(self) -> String {
        let leaf = match self {
            Source::UserRun | Source::MachineRun => "Run",
            Source::MachineRun32 => "Run32",
            Source::UserFolder | Source::CommonFolder => "StartupFolder",
        };
        format!(r"{APPROVED}\{leaf}")
    }
    fn folder(self) -> Option<PathBuf> {
        match self {
            Source::UserFolder => std::env::var_os("APPDATA").map(|d| PathBuf::from(d).join(STARTUP_SUBDIR)),
            Source::CommonFolder => std::env::var_os("ProgramData").map(|d| PathBuf::from(d).join(STARTUP_SUBDIR)),
            _ => None,
        }
    }
    fn scope(self) -> String {
        if self.is_machine() { "machine" } else { "user" }.into()
    }
}

// ---------- pure helpers (unit-tested) ----------

/// StartupApproved flag → enabled? Missing value or an even first byte (02, 06) means enabled;
/// an odd first byte (03, 07) means the user turned it off.
pub fn is_enabled(bytes: Option<&[u8]>) -> bool {
    match bytes.and_then(|b| b.first()) {
        None => true,
        Some(b) => b % 2 == 0,
    }
}

/// The 12 bytes Task Manager writes: enabled → `02` + 11 zeros; disabled → `03 00 00 00` + FILETIME (LE).
pub fn approved_bytes(enabled: bool, now: u64) -> [u8; 12] {
    let mut out = [0u8; 12];
    if enabled {
        out[0] = 0x02;
    } else {
        out[0] = 0x03;
        out[4..].copy_from_slice(&now.to_le_bytes());
    }
    out
}

/// Current time as a Windows FILETIME (100 ns ticks since 1601-01-01 UTC).
fn filetime_now() -> u64 {
    let d = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    (d.as_secs() + 11_644_473_600) * 10_000_000 + u64::from(d.subsec_nanos() / 100)
}

/// Expands `%VAR%` with `lookup`; unknown variables are left as they are.
fn expand_env_with(s: &str, lookup: impl Fn(&str) -> Option<String>) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(start) = rest.find('%') {
        out.push_str(&rest[..start]);
        let after = &rest[start + 1..];
        match after.find('%') {
            Some(end) if end > 0 && !after[..end].contains(' ') => {
                let name = &after[..end];
                match lookup(name) {
                    Some(v) => out.push_str(&v),
                    None => {
                        out.push('%');
                        out.push_str(name);
                        out.push('%');
                    }
                }
                rest = &after[end + 1..];
            }
            _ => {
                out.push('%');
                rest = after;
            }
        }
    }
    out.push_str(rest);
    out
}

fn expand_env(s: &str) -> String {
    expand_env_with(s, |n| std::env::var(n).ok())
}

/// The executable a Run command launches. `"C:\a b\x.exe" --min` → `C:\a b\x.exe`.
/// Unquoted commands with spaces are resolved the way Windows does: the shortest
/// space-separated prefix that `exists`, else the first token.
fn exe_path(command: &str, exists: impl Fn(&str) -> bool) -> String {
    let cmd = expand_env(command.trim());
    if let Some(stripped) = cmd.strip_prefix('"') {
        return stripped.split('"').next().unwrap_or("").to_string();
    }
    let parts: Vec<&str> = cmd.split(' ').collect();
    for i in 1..=parts.len() {
        let candidate = parts[..i].join(" ");
        if exists(&candidate) || exists(&format!("{candidate}.exe")) {
            return candidate;
        }
    }
    parts.first().copied().unwrap_or("").to_string()
}

/// Does the target exist? Bare names (`rundll32`, `ctfmon.exe`) are looked up in System32 and PATH.
fn target_exists(exe: &str) -> bool {
    if exe.is_empty() {
        return false;
    }
    let p = Path::new(exe);
    if p.is_absolute() {
        return p.exists() || Path::new(&format!("{exe}.exe")).exists();
    }
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Some(w) = std::env::var_os("SystemRoot") {
        dirs.push(PathBuf::from(&w).join("System32"));
        dirs.push(PathBuf::from(w));
    }
    if let Some(path) = std::env::var_os("PATH") {
        dirs.extend(std::env::split_paths(&path));
    }
    dirs.iter().any(|d| d.join(exe).exists() || d.join(format!("{exe}.exe")).exists())
}

fn make_id(src: Source, name: &str) -> String {
    format!("{}|{}", src.prefix(), name)
}

fn parse_id(id: &str) -> Option<(Source, &str)> {
    let (p, name) = id.split_once('|')?;
    if name.is_empty() {
        return None;
    }
    Some((Source::from_prefix(p)?, name))
}

/// `Discord.lnk` → `Discord`.
fn display_name(file_name: &str) -> String {
    Path::new(file_name)
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| file_name.to_string())
}

fn access_error(e: io::Error, machine: bool) -> String {
    if e.kind() == io::ErrorKind::PermissionDenied {
        if machine {
            "Precisa de administrador para alterar itens de todos os usuários.".into()
        } else {
            "O Windows negou acesso a esta entrada.".into()
        }
    } else {
        format!("Não foi possível alterar a entrada: {e}")
    }
}

// ---------- registry / disk ----------

fn approved_flag(src: Source, value_name: &str) -> Option<Vec<u8>> {
    src.hive()
        .open_subkey_with_flags(src.approved_subkey(), KEY_READ | KEY_WOW64_64KEY)
        .ok()?
        .get_raw_value(value_name)
        .ok()
        .map(|v| v.bytes)
}

fn run_key(src: Source) -> Option<RegKey> {
    let path = if src == Source::MachineRun32 { RUN32 } else { RUN };
    src.hive().open_subkey_with_flags(path, KEY_READ | KEY_WOW64_64KEY).ok()
}

fn list_run(src: Source, out: &mut Vec<StartupItem>) {
    let Some(key) = run_key(src) else { return };
    for (name, _) in key.enum_values().filter_map(Result::ok) {
        if name.is_empty() {
            continue; // the key's (Default) value is not an entry
        }
        let Ok(command) = key.get_value::<String, _>(&name) else { continue };
        if command.trim().is_empty() {
            continue;
        }
        let exe = exe_path(&command, |p| Path::new(p).is_file());
        out.push(StartupItem {
            id: make_id(src, &name),
            name: name.clone(),
            target_exists: target_exists(&exe),
            enabled: is_enabled(approved_flag(src, &name).as_deref()),
            command,
            location: src.label().into(),
            scope: src.scope(),
        });
    }
}

/// Resolves `.lnk` targets in one PowerShell call. Returns `(link path, target + arguments)`; empty on failure.
fn shortcut_targets(links: &[PathBuf]) -> Vec<(String, String)> {
    if links.is_empty() {
        return Vec::new();
    }
    let list = links
        .iter()
        .map(|p| format!("'{}'", p.display().to_string().replace('\'', "''")))
        .collect::<Vec<_>>()
        .join(",");
    let script = format!(
        "$s=New-Object -ComObject WScript.Shell;foreach($p in @({list})){{$l=$s.CreateShortcut($p);\
         Write-Output ($p+[char]9+$l.TargetPath+[char]9+$l.Arguments)}}"
    );
    crate::util::powershell(&script)
        .unwrap_or_default()
        .lines()
        .filter_map(|l| {
            let mut it = l.splitn(3, '\t');
            let link = it.next()?.to_string();
            let target = it.next()?.trim().to_string();
            let args = it.next().unwrap_or("").trim();
            Some((link, target, args.to_string()))
        })
        .map(|(link, target, args)| {
            let cmd = match (target.is_empty(), args.is_empty(), target.contains(' ')) {
                (true, _, _) => String::new(),
                (false, true, _) => target,
                (false, false, true) => format!("\"{target}\" {args}"),
                (false, false, false) => format!("{target} {args}"),
            };
            (link, cmd)
        })
        .collect()
}

fn list_folder(src: Source, out: &mut Vec<StartupItem>) {
    let Some(dir) = src.folder() else { return };
    let Ok(read) = std::fs::read_dir(&dir) else { return };
    let files: Vec<PathBuf> = read
        .filter_map(Result::ok)
        .filter(|e| e.file_type().map(|t| t.is_file()).unwrap_or(false))
        .map(|e| e.path())
        .filter(|p| !p.file_name().is_some_and(|n| n.eq_ignore_ascii_case("desktop.ini")))
        .collect();
    let links: Vec<PathBuf> = files
        .iter()
        .filter(|p| p.extension().is_some_and(|x| x.eq_ignore_ascii_case("lnk")))
        .cloned()
        .collect();
    let targets = shortcut_targets(&links);
    for path in files {
        let file_name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        let shown = path.display().to_string();
        let resolved = targets.iter().find(|(l, _)| l.eq_ignore_ascii_case(&shown)).map(|(_, t)| t.clone());
        let (command, exists) = match resolved {
            Some(t) if !t.is_empty() => {
                let exe = exe_path(&t, |p| Path::new(p).is_file());
                let ok = target_exists(&exe);
                (t, ok)
            }
            // A shortcut with a blank target (e.g. to a Store app) or a plain file: trust the file itself.
            _ => (shown, true),
        };
        out.push(StartupItem {
            id: make_id(src, &file_name),
            name: display_name(&file_name),
            command,
            location: src.label().into(),
            scope: src.scope(),
            enabled: is_enabled(approved_flag(src, &file_name).as_deref()),
            target_exists: exists,
        });
    }
}

/// Everything that starts with Windows from the Run keys and Startup folders, sorted by name.
pub fn list() -> Result<Vec<StartupItem>, String> {
    let mut out = Vec::new();
    for src in ALL {
        if src.is_folder() {
            list_folder(src, &mut out);
        } else {
            list_run(src, &mut out);
        }
    }
    out.sort_by_key(|i| i.name.to_lowercase());
    Ok(out)
}

fn entry_exists(src: Source, name: &str) -> bool {
    if src.is_folder() {
        // `name` must be a bare file name, never a path that escapes the folder.
        if name.contains(['\\', '/']) || name.contains("..") {
            return false;
        }
        src.folder().is_some_and(|d| d.join(name).is_file())
    } else {
        run_key(src).is_some_and(|k| k.get_raw_value(name).is_ok())
    }
}

/// Turns an entry on or off by writing its StartupApproved flag. The entry itself is never touched.
pub fn set_enabled(id: &str, enabled: bool) -> Result<(), String> {
    let (src, name) = parse_id(id).ok_or("Item de inicialização inválido.")?;
    if !entry_exists(src, name) {
        return Err("Este item não existe mais. Atualize a lista.".into());
    }
    let (key, _) = src
        .hive()
        .create_subkey_with_flags(src.approved_subkey(), KEY_SET_VALUE | KEY_WOW64_64KEY)
        .map_err(|e| access_error(e, src.is_machine()))?;
    let value = RegValue { bytes: approved_bytes(enabled, filetime_now()).to_vec(), vtype: REG_BINARY };
    key.set_raw_value(name, &value).map_err(|e| access_error(e, src.is_machine()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enabled_flag_parsing() {
        assert!(is_enabled(None));
        assert!(is_enabled(Some(&[])));
        assert!(is_enabled(Some(&[2, 0, 0, 0])));
        assert!(!is_enabled(Some(&[3, 0, 0, 0])));
        assert!(is_enabled(Some(&[6, 0, 0, 0])));
        assert!(!is_enabled(Some(&[7, 0, 0, 0])));
    }

    #[test]
    fn approved_bytes_layout() {
        assert_eq!(approved_bytes(true, 0xDEAD), [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        let ft: u64 = 0x01D9_1234_5678_9ABC;
        let off = approved_bytes(false, ft);
        assert_eq!(&off[..4], &[3, 0, 0, 0]);
        assert_eq!(&off[4..], &ft.to_le_bytes());
        assert!(!is_enabled(Some(&off)));
        assert!(is_enabled(Some(&approved_bytes(true, ft))));
    }

    #[test]
    fn filetime_is_after_2020() {
        // 2020-01-01 as FILETIME ≈ 132_223_104_000_000_000
        assert!(filetime_now() > 132_223_104_000_000_000);
    }

    #[test]
    fn env_expansion() {
        let look = |n: &str| n.eq_ignore_ascii_case("windir").then(|| r"C:\Windows".to_string());
        assert_eq!(expand_env_with(r"%windir%\system32\x.exe", look), r"C:\Windows\system32\x.exe");
        assert_eq!(expand_env_with(r"%NOPE%\a", look), r"%NOPE%\a");
        assert_eq!(expand_env_with("100% sure 50%", look), "100% sure 50%");
        assert_eq!(expand_env_with("plain", look), "plain");
    }

    #[test]
    fn exe_from_command() {
        let none = |_: &str| false;
        assert_eq!(exe_path(r#""C:\Program Files\App\app.exe" --min"#, none), r"C:\Program Files\App\app.exe");
        assert_eq!(exe_path(r"C:\Tools\x.exe /background", none), r"C:\Tools\x.exe");
        let has = |p: &str| p == r"C:\Program Files\App\app.exe";
        assert_eq!(exe_path(r"C:\Program Files\App\app.exe -silent", has), r"C:\Program Files\App\app.exe");
        assert_eq!(exe_path("  ", none), "");
    }

    #[test]
    fn ids_round_trip() {
        for src in ALL {
            let id = make_id(src, "Discord.lnk");
            assert_eq!(parse_id(&id), Some((src, "Discord.lnk")));
        }
        assert_eq!(parse_id("hkcu|a|b"), Some((Source::UserRun, "a|b")));
        assert_eq!(parse_id("bogus|x"), None);
        assert_eq!(parse_id("hkcu|"), None);
        assert_eq!(parse_id("nobar"), None);
    }

    #[test]
    fn approved_subkeys_match_sources() {
        assert!(Source::UserRun.approved_subkey().ends_with(r"StartupApproved\Run"));
        assert!(Source::MachineRun.approved_subkey().ends_with(r"StartupApproved\Run"));
        assert!(Source::MachineRun32.approved_subkey().ends_with(r"StartupApproved\Run32"));
        assert!(Source::UserFolder.approved_subkey().ends_with(r"StartupApproved\StartupFolder"));
        assert!(Source::CommonFolder.is_machine() && !Source::UserFolder.is_machine());
    }

    #[test]
    fn names_and_errors() {
        assert_eq!(display_name("Discord.lnk"), "Discord");
        let e = access_error(io::Error::from(io::ErrorKind::PermissionDenied), true);
        assert!(e.contains("Precisa de administrador"));
    }

    #[test]
    fn folder_names_cannot_escape() {
        assert!(!entry_exists(Source::UserFolder, r"..\..\x.lnk"));
        assert!(!entry_exists(Source::UserFolder, "a/b.lnk"));
    }

    #[test]
    fn bad_ids_are_rejected_without_writing() {
        assert!(set_enabled("bogus|x", false).is_err());
        assert!(set_enabled("hkcu|__unistaller_test_does_not_exist__", false).is_err());
    }

    #[test]
    fn bare_system_exe_is_found() {
        assert!(target_exists("cmd.exe"));
        assert!(!target_exists(r"C:\definitely\not\here.exe"));
        assert!(!target_exists(""));
    }

    /// Read-only smoke test against this PC: listing must not fail.
    #[test]
    fn list_does_not_fail() {
        let items = list().expect("list");
        assert!(items.iter().all(|i| parse_id(&i.id).is_some()));
    }
}
