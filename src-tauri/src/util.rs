//! Small helpers shared by every engine module.
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// A `Command` that never flashes a console window.
pub fn hidden(program: &str) -> Command {
    let mut c = Command::new(program);
    c.creation_flags(CREATE_NO_WINDOW);
    c
}

/// Runs a PowerShell script and returns stdout (UTF-8). Non-zero exit → Err(stderr).
pub fn powershell(script: &str) -> Result<String, String> {
    let full = format!("$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;{script}");
    let out = hidden("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", &full])
        .output()
        .map_err(|e| format!("Não foi possível iniciar o PowerShell: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}

pub fn is_admin() -> bool {
    unsafe { windows::Win32::UI::Shell::IsUserAnAdmin().as_bool() }
}

/// `%LOCALAPPDATA%\Unistaller`, created on first use.
pub fn data_dir() -> PathBuf {
    let dir = dirs::data_local_dir().unwrap_or_else(std::env::temp_dir).join("Unistaller");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

/// Total size of the files under `path` (or of `path` itself if it is a file). Unreadable entries are skipped.
pub fn dir_size(path: &Path) -> u64 {
    walkdir::WalkDir::new(path)
        .into_iter()
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_file())
        .filter_map(|e| e.metadata().ok())
        .map(|m| m.len())
        .sum()
}

/// Expands `%VAR%` references using the current environment; unknown variables stay as written.
pub fn expand_env(s: &str) -> String {
    let mut out = String::new();
    let mut rest = s;
    while let Some(start) = rest.find('%') {
        out.push_str(&rest[..start]);
        let after = &rest[start + 1..];
        match after.find('%') {
            Some(end) => {
                let var = &after[..end];
                match std::env::var(var) {
                    Ok(v) if !var.is_empty() => out.push_str(&v),
                    _ => { out.push('%'); out.push_str(var); out.push('%'); }
                }
                rest = &after[end + 1..];
            }
            None => { out.push('%'); rest = after; }
        }
    }
    out.push_str(rest);
    out
}

/// Registry path helpers. Paths look like `HKLM\SOFTWARE\...` (64-bit view),
/// `HKLM32\SOFTWARE\...` (32-bit view) or `HKCU\Software\...`.
pub mod reg {
    use winreg::enums::*;
    use winreg::{RegKey, HKEY};

    pub fn split(path: &str) -> Option<(HKEY, u32, &str)> {
        let (hive, sub) = path.split_once('\\').unwrap_or((path, ""));
        match hive.to_ascii_uppercase().as_str() {
            "HKLM" | "HKEY_LOCAL_MACHINE" => Some((HKEY_LOCAL_MACHINE, KEY_WOW64_64KEY, sub)),
            "HKLM32" => Some((HKEY_LOCAL_MACHINE, KEY_WOW64_32KEY, sub)),
            "HKCU" | "HKEY_CURRENT_USER" => Some((HKEY_CURRENT_USER, KEY_WOW64_64KEY, sub)),
            _ => None,
        }
    }

    pub fn open(path: &str, write: bool) -> std::io::Result<RegKey> {
        let (hive, view, sub) = split(path)
            .ok_or_else(|| std::io::Error::new(std::io::ErrorKind::InvalidInput, "hive desconhecida"))?;
        let access = if write { KEY_ALL_ACCESS } else { KEY_READ };
        RegKey::predef(hive).open_subkey_with_flags(sub, access | view)
    }

    pub fn exists(path: &str) -> bool {
        open(path, false).is_ok()
    }

    /// Path in the form `reg.exe` understands with `/reg:64`.
    pub fn for_reg_exe(path: &str) -> String {
        if let Some(rest) = path.strip_prefix("HKLM32\\") {
            match rest.split_once('\\') {
                Some((first, tail)) if first.eq_ignore_ascii_case("SOFTWARE") => format!("HKLM\\SOFTWARE\\WOW6432Node\\{tail}"),
                _ => format!("HKLM\\{rest}"),
            }
        } else {
            path.to_string()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn expands_known_and_keeps_unknown_vars() {
        std::env::set_var("UNISTALLER_T", "X");
        assert_eq!(expand_env("%UNISTALLER_T%\\a"), "X\\a");
        assert_eq!(expand_env("%NOPE_NOT_SET%\\a"), "%NOPE_NOT_SET%\\a");
        assert_eq!(expand_env("100%"), "100%");
    }

    #[test]
    fn hklm32_maps_to_wow6432node_for_reg_exe() {
        assert_eq!(reg::for_reg_exe(r"HKLM32\SOFTWARE\Microsoft\X"), r"HKLM\SOFTWARE\WOW6432Node\Microsoft\X");
        assert_eq!(reg::for_reg_exe(r"HKCU\Software\X"), r"HKCU\Software\X");
    }
}
