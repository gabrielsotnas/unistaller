//! Installed program inventory: Win32 entries from the three Uninstall registry
//! views plus Microsoft Store packages.
use crate::score::{compact, is_vetoed};
use crate::types::App;
use crate::util::{dir_size, expand_env, powershell};
use rayon::prelude::*;
use serde::Deserialize;
use std::collections::HashSet;
use std::path::Path;
use winreg::enums::*;
use winreg::RegKey;

pub const UNINSTALL: &str = r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall";

pub fn list_apps() -> Result<Vec<App>, String> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    let views = [
        (HKEY_LOCAL_MACHINE, "HKLM", KEY_WOW64_64KEY),
        (HKEY_LOCAL_MACHINE, "HKLM32", KEY_WOW64_32KEY),
        (HKEY_CURRENT_USER, "HKCU", KEY_WOW64_64KEY),
    ];
    for (hive, label, view) in views {
        let Ok(root) = RegKey::predef(hive).open_subkey_with_flags(UNINSTALL, KEY_READ | view) else { continue };
        for sub in root.enum_keys().flatten() {
            let Ok(k) = root.open_subkey_with_flags(&sub, KEY_READ | view) else { continue };
            if let Some(app) = read_entry(&k, format!(r"{label}\{UNINSTALL}\{sub}")) {
                let key = format!("{}|{}", compact(&app.name), app.version.clone().unwrap_or_default());
                if seen.insert(key) {
                    out.push(app);
                }
            }
        }
    }
    out.extend(store_apps().unwrap_or_default());

    // Measure apps that do not report a size, in parallel.
    out.par_iter_mut()
        .filter(|a| a.size_bytes.is_none())
        .for_each(|a| {
            if let Some(loc) = a.install_location.as_deref() {
                if !is_vetoed(loc) && Path::new(loc).is_dir() {
                    a.size_bytes = Some(dir_size(Path::new(loc)));
                }
            }
        });

    out.sort_by_key(|a| a.name.to_lowercase());
    Ok(out)
}

fn text(k: &RegKey, name: &str) -> Option<String> {
    k.get_value::<String, _>(name).ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

fn dword(k: &RegKey, name: &str) -> Option<u32> {
    k.get_value::<u32, _>(name).ok()
}

pub fn clean_location(s: &str) -> String {
    expand_env(s.trim().trim_matches('"')).trim_end_matches('\\').to_string()
}

fn read_entry(k: &RegKey, key_path: String) -> Option<App> {
    let name = text(k, "DisplayName")?;
    if dword(k, "SystemComponent") == Some(1) || text(k, "ParentKeyName").is_some() {
        return None;
    }
    if let Some(rt) = text(k, "ReleaseType") {
        if ["update", "hotfix", "security update"].contains(&rt.to_lowercase().as_str()) {
            return None;
        }
    }
    let uninstall_string = text(k, "UninstallString");
    let quiet_uninstall_string = text(k, "QuietUninstallString");
    if uninstall_string.is_none() && quiet_uninstall_string.is_none() {
        return None;
    }
    Some(App {
        id: key_path.clone(),
        name,
        publisher: text(k, "Publisher"),
        version: text(k, "DisplayVersion"),
        install_date: text(k, "InstallDate").filter(|d| d.len() == 8 && d.chars().all(|c| c.is_ascii_digit())),
        size_bytes: dword(k, "EstimatedSize").filter(|&s| s > 0).map(|kb| kb as u64 * 1024),
        install_location: text(k, "InstallLocation").map(|s| clean_location(&s)).filter(|s| s.len() > 3),
        uninstall_string,
        quiet_uninstall_string,
        display_icon: text(k, "DisplayIcon"),
        kind: "win32".into(),
        registry_key: Some(key_path),
        package_full_name: None,
    })
}

#[derive(Deserialize)]
struct StoreRow {
    n: String,
    p: Option<String>,
    v: Option<String>,
    f: String,
    l: Option<String>,
    g: Option<String>,
    d: Option<String>,
}

const STORE_SCRIPT: &str = r#"
$ErrorActionPreference='SilentlyContinue'
$sa=@{}; Get-StartApps | ForEach-Object { $pfn=($_.AppID -split '!')[0]; if(-not $sa.ContainsKey($pfn)){ $sa[$pfn]=$_.Name } }
$r = foreach ($p in Get-AppxPackage -PackageTypeFilter Main) {
  if ($p.IsFramework -or $p.NonRemovable -or $p.SignatureKind -ne 'Store') { continue }
  $m = Get-AppxPackageManifest $p
  $dn = [string]$m.Package.Properties.DisplayName
  if (-not $dn -or $dn -like 'ms-resource:*') { $dn = $sa[$p.PackageFamilyName] }
  if (-not $dn) { $dn = $p.Name }
  $pub = [string]$m.Package.Properties.PublisherDisplayName
  if ($pub -like 'ms-resource:*') { $pub = '' }
  $d = ''; try { $d = (Get-Item -LiteralPath $p.InstallLocation).CreationTime.ToString('yyyyMMdd') } catch {}
  [pscustomobject]@{ n=$dn; p=$pub; v=[string]$p.Version; f=$p.PackageFullName; l=[string]$p.InstallLocation; g=[string]$m.Package.Properties.Logo; d=$d }
}
ConvertTo-Json -InputObject @($r) -Compress
"#;

fn store_apps() -> Result<Vec<App>, String> {
    let json = powershell(STORE_SCRIPT)?;
    let rows: Vec<StoreRow> = serde_json::from_str(json.trim()).map_err(|e| e.to_string())?;
    Ok(rows
        .into_iter()
        .map(|r| {
            let loc = r.l.filter(|s| !s.is_empty());
            App {
                id: format!("store:{}", r.f),
                name: r.n,
                publisher: r.p.filter(|s| !s.is_empty()),
                version: r.v.filter(|s| !s.is_empty()),
                install_date: r.d.filter(|s| s.len() == 8),
                size_bytes: None,
                display_icon: match (&loc, r.g.filter(|s| !s.is_empty())) {
                    (Some(l), Some(g)) => Some(format!("{l}\\{g}")),
                    _ => None,
                },
                install_location: loc,
                uninstall_string: None,
                quiet_uninstall_string: None,
                kind: "store".into(),
                registry_key: None,
                package_full_name: Some(r.f),
            }
        })
        .collect())
}

/// `"C:\x\a.exe",0` → `C:\x\a.exe` (environment variables expanded).
pub fn parse_display_icon(s: &str) -> String {
    let s = s.trim();
    let without_index = match s.rfind(',') {
        Some(i) if s[i + 1..].trim().trim_start_matches('-').chars().all(|c| c.is_ascii_digit()) => &s[..i],
        _ => s,
    };
    expand_env(without_index.trim().trim_matches('"'))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_display_icon() {
        assert_eq!(parse_display_icon("\"C:\\x\\a.exe\",0"), "C:\\x\\a.exe");
        assert_eq!(parse_display_icon("C:\\x\\a.exe,-101"), "C:\\x\\a.exe");
        assert_eq!(parse_display_icon("C:\\x\\a.ico"), "C:\\x\\a.ico");
    }

    #[test]
    fn lists_real_apps_on_this_machine() {
        let apps = list_apps().unwrap();
        assert!(!apps.is_empty());
        assert!(apps.iter().all(|a| !a.name.is_empty()));
    }
}
