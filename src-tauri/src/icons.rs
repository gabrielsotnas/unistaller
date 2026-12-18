//! Program icons as PNG data URLs. Win32 icons come from one batched
//! PowerShell/System.Drawing call; Store logos are read from the package.
//! Results (including misses, as "") are cached in data_dir/icons.json by source path.
use crate::apps::parse_display_icon;
use crate::score::compact;
use crate::types::App;
use crate::util::{data_dir, powershell};
use base64::Engine;
use std::collections::HashMap;
use std::path::{Path, PathBuf};

fn cache_file() -> PathBuf {
    data_dir().join("icons.json")
}

fn load_cache() -> HashMap<String, String> {
    std::fs::read_to_string(cache_file()).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

pub fn get_icons(apps: &[App]) -> Result<HashMap<String, String>, String> {
    let mut cache = load_cache();
    let mut source_of: Vec<(String, String)> = Vec::new(); // (app id, source path)
    let mut to_extract: Vec<String> = Vec::new();

    for app in apps {
        let Some(src) = icon_source(app) else { continue };
        if !cache.contains_key(&src) {
            if app.kind == "store" {
                let data = std::fs::read(&src).ok().map(|b| png_url(&b)).unwrap_or_default();
                cache.insert(src.clone(), data);
            } else if !to_extract.contains(&src) {
                to_extract.push(src.clone());
            }
        }
        source_of.push((app.id.clone(), src));
    }

    if !to_extract.is_empty() {
        for (path, b64) in extract_win32(&to_extract).unwrap_or_default() {
            let url = if b64.is_empty() { String::new() } else { format!("data:image/png;base64,{b64}") };
            cache.insert(path, url);
        }
        for p in &to_extract {
            cache.entry(p.clone()).or_default();
        }
    }
    let _ = std::fs::write(cache_file(), serde_json::to_string(&cache).unwrap_or_default());

    Ok(source_of
        .into_iter()
        .filter_map(|(id, src)| cache.get(&src).filter(|u| !u.is_empty()).map(|u| (id, u.clone())))
        .collect())
}

fn png_url(bytes: &[u8]) -> String {
    format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes))
}

/// The file an icon should be taken from, if one exists.
fn icon_source(app: &App) -> Option<String> {
    if app.kind == "store" {
        return store_logo(Path::new(app.display_icon.as_deref()?)).map(|p| p.to_string_lossy().into_owned());
    }
    if let Some(di) = app.display_icon.as_deref() {
        let p = parse_display_icon(di);
        let lower = p.to_lowercase();
        if (lower.ends_with(".exe") || lower.ends_with(".ico")) && Path::new(&p).is_file() {
            return Some(p);
        }
    }
    // Fall back to the executable in the install folder whose name looks most like the app.
    let dir = Path::new(app.install_location.as_deref()?);
    let want = compact(&app.name);
    let exes: Vec<PathBuf> = std::fs::read_dir(dir)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x.eq_ignore_ascii_case("exe")))
        .filter(|p| !p.file_name().unwrap().to_string_lossy().to_lowercase().starts_with("unins"))
        .collect();
    exes.iter()
        .find(|p| want.contains(&compact(&p.file_stem().unwrap().to_string_lossy())))
        .or(exes.first())
        .map(|p| p.to_string_lossy().into_owned())
}

/// Store manifests name `Assets\StoreLogo.png`, but the files on disk carry
/// scale qualifiers (`StoreLogo.scale-200.png`). Pick the best one.
fn store_logo(declared: &Path) -> Option<PathBuf> {
    if declared.is_file() {
        return Some(declared.to_path_buf());
    }
    let dir = declared.parent()?;
    let stem = declared.file_stem()?.to_string_lossy().to_lowercase();
    let mut found: Vec<PathBuf> = std::fs::read_dir(dir)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            let n = p.file_name().unwrap().to_string_lossy().to_lowercase();
            n.starts_with(&format!("{stem}.")) && n.ends_with(".png") && !n.contains("contrast")
        })
        .collect();
    found.sort_by_key(|p| {
        let n = p.to_string_lossy().to_lowercase();
        if n.contains("scale-200") { 0 } else if n.contains("scale-100") { 1 } else { 2 }
    });
    found.into_iter().next()
}

fn extract_win32(paths: &[String]) -> Result<HashMap<String, String>, String> {
    let list = std::env::temp_dir().join(format!("unistaller-icons-{}.json", std::process::id()));
    std::fs::write(&list, serde_json::to_string(paths).unwrap()).map_err(|e| e.to_string())?;
    let script = format!(
        r#"Add-Type -AssemblyName System.Drawing
$o=@{{}}
foreach($p in (Get-Content -Raw -LiteralPath '{}' | ConvertFrom-Json)) {{
  try {{
    $i=[System.Drawing.Icon]::ExtractAssociatedIcon($p); $b=$i.ToBitmap(); $ms=New-Object IO.MemoryStream
    $b.Save($ms,[System.Drawing.Imaging.ImageFormat]::Png); $o[$p]=[Convert]::ToBase64String($ms.ToArray())
  }} catch {{ $o[$p]='' }}
}}
$o | ConvertTo-Json -Compress"#,
        list.to_string_lossy().replace('\'', "''")
    );
    let out = powershell(&script);
    let _ = std::fs::remove_file(&list);
    let out = out?;
    serde_json::from_str(out.trim()).map_err(|e| e.to_string())
}
