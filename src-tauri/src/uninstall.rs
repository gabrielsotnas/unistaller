//! Runs the vendor uninstaller and waits for its real end, including copies
//! that NSIS / Inno relaunch from %TEMP% after the first process exits.
use crate::types::{App, UninstallResult};
use crate::util::{hidden, powershell, reg};
use std::collections::HashSet;
use std::os::windows::process::CommandExt;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use sysinfo::{Pid, ProcessesToUpdate, System};

const POLL: Duration = Duration::from_millis(750);
const MAX_WAIT: Duration = Duration::from_secs(30 * 60);

/// `{GUID}` of an MSI uninstall string, if it is one.
fn msi_guid(s: &str) -> Option<&str> {
    if !s.to_lowercase().contains("msiexec") {
        return None;
    }
    let start = s.find('{')?;
    let end = start + s[start..].find('}')?;
    Some(&s[start..=end])
}

/// Lowercase file name of the executable a command line starts with.
fn exe_name(cmd: &str) -> String {
    let cmd = cmd.trim();
    let path = if let Some(rest) = cmd.strip_prefix('"') {
        rest.split('"').next().unwrap_or("")
    } else {
        let lower = cmd.to_lowercase();
        match lower.find(".exe") {
            Some(i) => &cmd[..i + 4],
            None => cmd.split_whitespace().next().unwrap_or(""),
        }
    };
    path.rsplit('\\').next().unwrap_or("").to_lowercase()
}

/// The command line to run, or None when the app has no uninstaller.
pub fn build_command(app: &App, silent: bool) -> Option<String> {
    if silent {
        if let Some(q) = app.quiet_uninstall_string.as_deref() {
            return Some(q.to_string());
        }
    }
    let s = app.uninstall_string.as_deref().or(app.quiet_uninstall_string.as_deref())?;
    if let Some(guid) = msi_guid(s) {
        return Some(if silent { format!("MsiExec.exe /X{guid} /qn /norestart") } else { format!("MsiExec.exe /X{guid}") });
    }
    if !silent {
        return Some(s.to_string());
    }
    let exe = exe_name(s);
    Some(if exe.starts_with("unins") && !exe.starts_with("uninst") {
        format!("{s} /VERYSILENT /SUPPRESSMSGBOXES /NORESTART") // Inno Setup
    } else if exe.starts_with("uninst") {
        format!("{s} /S") // NSIS
    } else {
        s.to_string()
    })
}

pub fn run(app: &App, silent: bool) -> Result<UninstallResult, String> {
    if app.kind == "store" {
        return run_store(app);
    }
    let cmd = build_command(app, silent).ok_or("Este programa não tem um desinstalador registrado.")?;
    let started = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let mut child = hidden("cmd.exe")
        .raw_arg(format!("/S /C \"{cmd}\""))
        .spawn()
        .map_err(|e| format!("Não foi possível iniciar o desinstalador: {e}"))?;
    let root = Pid::from_u32(child.id());
    let status = child.wait().map_err(|e| e.to_string())?;
    wait_for_followers(root, started);

    let still_installed = app.registry_key.as_deref().map(reg::exists).unwrap_or(false);
    Ok(UninstallResult { exit_code: status.code(), still_installed })
}

fn is_uninstaller_name(name: &str) -> bool {
    let n = name.to_lowercase();
    n == "au_.exe" || n == "un_a.exe" || n.starts_with("unins") || n.starts_with("_iu") || n.starts_with("un_")
}

/// Polls until no process from the uninstaller's tree, and no uninstaller copy
/// started after `started` (by name, or running from %TEMP%), is alive for two polls in a row.
fn wait_for_followers(root: Pid, started: u64) {
    let temp = std::env::temp_dir().to_string_lossy().to_lowercase();
    let me = Pid::from_u32(std::process::id());
    let mut tree: HashSet<Pid> = HashSet::from([root]);
    let mut sys = System::new();
    let deadline = Instant::now() + MAX_WAIT;
    let mut quiet_polls = 0;

    while Instant::now() < deadline {
        sys.refresh_processes(ProcessesToUpdate::All, true);
        // Grow the tree with children of known members (a few passes cover deep chains).
        for _ in 0..3 {
            for (pid, p) in sys.processes() {
                if p.parent().is_some_and(|pp| tree.contains(&pp)) {
                    tree.insert(*pid);
                }
            }
        }
        let active = sys.processes().iter().any(|(pid, p)| {
            if *pid == me {
                return false;
            }
            if tree.contains(pid) && *pid != root {
                return true;
            }
            if p.start_time() + 1 < started {
                return false;
            }
            let from_temp = p.exe().is_some_and(|e| e.to_string_lossy().to_lowercase().starts_with(&temp));
            from_temp || is_uninstaller_name(&p.name().to_string_lossy())
        });
        if active {
            quiet_polls = 0;
        } else {
            quiet_polls += 1;
            if quiet_polls >= 2 {
                return;
            }
        }
        std::thread::sleep(POLL);
    }
}

fn run_store(app: &App) -> Result<UninstallResult, String> {
    let full = app.package_full_name.as_deref().ok_or("Pacote da Store sem nome completo.")?.replace('\'', "''");
    powershell(&format!("Remove-AppxPackage -Package '{full}'"))?;
    let left = powershell(&format!(
        "if (Get-AppxPackage | Where-Object {{ $_.PackageFullName -eq '{full}' }}) {{ '1' }} else {{ '0' }}"
    ))?;
    Ok(UninstallResult { exit_code: Some(0), still_installed: left.trim() == "1" })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn app(uninstall: &str, quiet: Option<&str>) -> App {
        App {
            uninstall_string: Some(uninstall.into()),
            quiet_uninstall_string: quiet.map(Into::into),
            kind: "win32".into(),
            ..Default::default()
        }
    }

    #[test]
    fn prefers_quiet_string_when_silent() {
        let a = app(r#""C:\x\uninst.exe""#, Some(r#""C:\x\uninst.exe" /S /quiet"#));
        assert_eq!(build_command(&a, true).unwrap(), r#""C:\x\uninst.exe" /S /quiet"#);
        assert_eq!(build_command(&a, false).unwrap(), r#""C:\x\uninst.exe""#);
    }

    #[test]
    fn msi_uses_x_never_i() {
        let a = app("MsiExec.exe /I{1234-ABCD}", None);
        assert_eq!(build_command(&a, true).unwrap(), "MsiExec.exe /X{1234-ABCD} /qn /norestart");
        assert_eq!(build_command(&a, false).unwrap(), "MsiExec.exe /X{1234-ABCD}");
    }

    #[test]
    fn inno_and_nsis_silent_switches() {
        let inno = app(r#""C:\Program Files\App\unins000.exe""#, None);
        assert_eq!(build_command(&inno, true).unwrap(), r#""C:\Program Files\App\unins000.exe" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART"#);
        let nsis = app(r"C:\Program Files\App\Uninstall.exe", None);
        assert_eq!(build_command(&nsis, true).unwrap(), r"C:\Program Files\App\Uninstall.exe /S");
        let other = app(r"C:\App\remove.exe --x", None);
        assert_eq!(build_command(&other, true).unwrap(), r"C:\App\remove.exe --x");
    }

    #[test]
    fn no_uninstaller_gives_none() {
        let a = App { kind: "win32".into(), ..Default::default() };
        assert!(build_command(&a, false).is_none());
    }

    #[test]
    fn still_installed_follows_registry_key() {
        assert!(reg::exists(r"HKCU\Software"));
        assert!(!reg::exists(r"HKCU\Software\UnistallerDoesNotExist123"));
    }
}
