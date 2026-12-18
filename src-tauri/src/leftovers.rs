//! Finds what an uninstalled program left behind and explains why each item
//! is believed to belong to it.
use crate::apps::clean_location;
use crate::score::{combine, is_vetoed, name_match, publisher_key, PRESELECT};
use crate::types::{App, Leftover};
use crate::util::{dir_size, reg};
use rayon::prelude::*;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use winreg::enums::*;
use winreg::RegKey;

const MIN_CONFIDENCE: u8 = 20;

#[derive(Default)]
struct Candidate {
    kind: &'static str,
    path: String,
    value_name: Option<String>,
    signals: Vec<f32>,
    reasons: Vec<String>,
    /// Strongest name match that put it here (used to compare against other apps).
    strength: f32,
}

#[derive(Default)]
struct Collector(BTreeMap<String, Candidate>);

impl Collector {
    fn add(&mut self, kind: &'static str, path: &str, value_name: Option<&str>, signal: f32, strength: f32, reason: String) {
        let key = format!("{}|{}", path.to_lowercase(), value_name.unwrap_or("").to_lowercase());
        let c = self.0.entry(key).or_insert_with(|| Candidate {
            kind,
            path: path.to_string(),
            value_name: value_name.map(String::from),
            ..Default::default()
        });
        c.signals.push(signal);
        c.strength = c.strength.max(strength);
        if !c.reasons.contains(&reason) {
            c.reasons.push(reason);
        }
    }
}

fn match_reason(m: f32, what: &str) -> (f32, String) {
    if m >= 1.0 {
        (0.85, format!("O nome {what} é igual ao do programa"))
    } else if m >= 0.6 {
        (0.6, format!("O nome {what} contém o nome do programa"))
    } else {
        (0.4, format!("O nome {what} parece com o do programa"))
    }
}

fn file_roots() -> Vec<PathBuf> {
    let env = |k: &str| std::env::var(k).ok().map(PathBuf::from);
    let mut roots: Vec<PathBuf> = [env("ProgramFiles"), env("ProgramFiles(x86)"), env("ProgramData"), dirs::data_dir(), dirs::data_local_dir()]
        .into_iter()
        .flatten()
        .collect();
    if let Some(home) = dirs::home_dir() {
        roots.push(home.join(r"AppData\LocalLow"));
    }
    if let Some(d) = dirs::data_dir() {
        roots.push(d.join(r"Microsoft\Windows\Start Menu\Programs"));
    }
    if let Some(pd) = env("ProgramData") {
        roots.push(pd.join(r"Microsoft\Windows\Start Menu\Programs"));
    }
    roots.sort();
    roots.dedup();
    roots
}

fn child_dirs(dir: &Path) -> Vec<(String, PathBuf)> {
    std::fs::read_dir(dir)
        .map(|rd| {
            rd.flatten()
                .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
                .map(|e| (e.file_name().to_string_lossy().into_owned(), e.path()))
                .collect()
        })
        .unwrap_or_default()
}

fn scan_files(app: &App, pubk: &str, c: &mut Collector) {
    for root in file_roots() {
        for (name, path) in child_dirs(&root) {
            let p = path.to_string_lossy();
            let m = name_match(&app.name, &name);
            if m > 0.0 {
                let (s, r) = match_reason(m, "da pasta");
                c.add("folder", &p, None, s, m, r);
            } else if !pubk.is_empty() && publisher_key(&name) == pubk {
                for (sub, subpath) in child_dirs(&path) {
                    let m = name_match(&app.name, &sub);
                    if m > 0.0 {
                        let (s, r) = match_reason(m, "da pasta");
                        let sp = subpath.to_string_lossy();
                        c.add("folder", &sp, None, s, m, r);
                        c.add("folder", &sp, None, 0.3, m, format!("Fica dentro da pasta do editor ({name})"));
                    }
                }
            }
        }
    }
    // Shortcuts with exactly the app's name on the desktops and in the Start menu root.
    let mut lnk_dirs: Vec<PathBuf> = file_roots().into_iter().filter(|r| r.ends_with("Programs")).collect();
    lnk_dirs.extend(dirs::desktop_dir());
    if let Ok(public) = std::env::var("PUBLIC") {
        lnk_dirs.push(Path::new(&public).join("Desktop"));
    }
    for d in lnk_dirs {
        let Ok(rd) = std::fs::read_dir(&d) else { continue };
        for e in rd.flatten() {
            let p = e.path();
            if p.extension().is_some_and(|x| x.eq_ignore_ascii_case("lnk"))
                && name_match(&app.name, &p.file_stem().unwrap().to_string_lossy()) >= 1.0
            {
                c.add("file", &p.to_string_lossy(), None, 0.8, 1.0, "Atalho com o nome do programa".into());
            }
        }
    }
}

fn scan_registry(app: &App, pubk: &str, c: &mut Collector) {
    let roots = [
        (HKEY_CURRENT_USER, "HKCU", "Software"),
        (HKEY_LOCAL_MACHINE, "HKLM", "SOFTWARE"),
        (HKEY_LOCAL_MACHINE, "HKLM", r"SOFTWARE\WOW6432Node"),
    ];
    for (hive, label, base) in roots {
        let Ok(k) = RegKey::predef(hive).open_subkey_with_flags(base, KEY_READ | KEY_WOW64_64KEY) else { continue };
        for name in k.enum_keys().flatten() {
            let path = format!(r"{label}\{base}\{name}");
            let m = name_match(&app.name, &name);
            if m > 0.0 {
                let (s, r) = match_reason(m, "da chave");
                c.add("key", &path, None, s - 0.05, m, r);
            } else if !pubk.is_empty() && publisher_key(&name) == pubk {
                let Ok(pk) = k.open_subkey_with_flags(&name, KEY_READ | KEY_WOW64_64KEY) else { continue };
                for sub in pk.enum_keys().flatten() {
                    let m = name_match(&app.name, &sub);
                    if m > 0.0 {
                        let (s, r) = match_reason(m, "da chave");
                        let sp = format!(r"{path}\{sub}");
                        c.add("key", &sp, None, s - 0.05, m, r);
                        c.add("key", &sp, None, 0.3, m, format!("Fica dentro da chave do editor ({name})"));
                    }
                }
            }
        }
    }
    if let Some(key) = app.registry_key.as_deref() {
        if reg::exists(key) {
            c.add("key", key, None, 0.9, 1.0, "Registro de desinstalação que ficou para trás".into());
        }
    }
}

fn scan_run_values(install: &str, c: &mut Collector) {
    let install = install.to_lowercase();
    if install.len() <= 3 {
        return;
    }
    for path in [
        r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
        r"HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Run",
        r"HKLM\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run",
    ] {
        let Ok(k) = reg::open(path, false) else { continue };
        for (name, _) in k.enum_values().flatten() {
            if let Ok(data) = k.get_value::<String, _>(&name) {
                if data.to_lowercase().contains(&install) {
                    c.add("value", path, Some(&name), 0.9, 1.0, "Abria o programa removido junto com o Windows".into());
                }
            }
        }
    }
}

fn is_inside(child: &str, parent: &str) -> bool {
    let (c, p) = (child.to_lowercase(), parent.to_lowercase());
    c == p || c.starts_with(&format!("{p}\\"))
}

pub fn scan(app: &App, others: &[App]) -> Vec<Leftover> {
    let mut c = Collector::default();
    let pubk = app.publisher.as_deref().map(publisher_key).unwrap_or_default();
    let install = app.install_location.as_deref().map(clean_location).filter(|s| s.len() > 3);

    if let Some(loc) = install.as_deref() {
        if Path::new(loc).is_dir() {
            c.add("folder", loc, None, 0.98, 1.0, "Pasta de instalação do programa".into());
        }
        scan_run_values(loc, &mut c);
    }
    scan_files(app, &pubk, &mut c);
    scan_registry(app, &pubk, &mut c);

    let other_locations: Vec<String> = others.iter().filter_map(|o| o.install_location.as_deref().map(clean_location)).filter(|l| l.len() > 3).collect();

    let mut out: Vec<Leftover> = c
        .0
        .into_values()
        .filter(|cand| cand.kind == "value" || !is_vetoed(&cand.path))
        .filter(|cand| {
            // Never touch another installed program's folder, or a folder that contains one.
            cand.kind == "value"
                || cand.kind == "key"
                || !other_locations.iter().any(|l| is_inside(l, &cand.path) || is_inside(&cand.path, l))
        })
        .map(|cand| {
            let last = cand.path.rsplit('\\').next().unwrap_or("").to_string();
            let mut reasons = cand.reasons.clone();
            let mut penalty = 1.0;
            let mut shared = false;
            if cand.kind != "value" && Some(cand.path.as_str()) != install.as_deref() {
                let rivals: Vec<&str> = others
                    .iter()
                    .filter(|o| {
                        let om = name_match(&o.name, &last);
                        om > 0.0 && om >= cand.strength
                    })
                    .map(|o| o.name.as_str())
                    .collect();
                if let Some(first) = rivals.first() {
                    shared = true;
                    penalty = 0.5;
                    reasons.push(if rivals.len() > 1 {
                        format!("Também combina com {first} e mais {}", rivals.len() - 1)
                    } else {
                        format!("Também combina com {first}")
                    });
                }
            }
            let confidence = ((combine(&cand.signals) * penalty) * 100.0).round().clamp(0.0, 100.0) as u8;
            Leftover {
                id: String::new(),
                kind: cand.kind.to_string(),
                path: cand.path,
                value_name: cand.value_name,
                size_bytes: 0,
                confidence,
                reasons,
                selected: confidence >= PRESELECT && !shared,
            }
        })
        .filter(|l| l.confidence >= MIN_CONFIDENCE)
        .collect();

    out.par_iter_mut().for_each(|l| {
        l.size_bytes = match l.kind.as_str() {
            "folder" => dir_size(Path::new(&l.path)),
            "file" => std::fs::metadata(&l.path).map(|m| m.len()).unwrap_or(0),
            _ => 0,
        };
    });
    out.sort_by(|a, b| b.confidence.cmp(&a.confidence).then(a.path.cmp(&b.path)));
    for (i, l) in out.iter_mut().enumerate() {
        l.id = format!("lf-{i}");
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inside_is_case_insensitive_and_segment_aware() {
        assert!(is_inside(r"C:\Program Files\Steam\bin", r"c:\program files\steam"));
        assert!(!is_inside(r"C:\Program Files\SteamVR", r"C:\Program Files\Steam"));
    }

    #[test]
    fn install_folder_of_root_is_never_offered() {
        let app = App { name: "Zzq Unlikely App".into(), install_location: Some(r"C:\Program Files".into()), kind: "win32".into(), ..Default::default() };
        let found = scan(&app, &[]);
        assert!(found.iter().all(|l| !l.path.eq_ignore_ascii_case(r"C:\Program Files")));
    }

    #[test]
    fn finds_and_ranks_a_fake_leftover_folder() {
        let base = dirs::data_local_dir().unwrap().join("ZzqUnistallerTestApp");
        std::fs::create_dir_all(&base).unwrap();
        std::fs::write(base.join("a.txt"), b"hello").unwrap();
        let app = App { name: "ZzqUnistallerTestApp".into(), kind: "win32".into(), ..Default::default() };
        let found = scan(&app, &[]);
        let _ = std::fs::remove_dir_all(&base);
        let hit = found.iter().find(|l| l.path.eq_ignore_ascii_case(&base.to_string_lossy())).expect("leftover found");
        assert_eq!(hit.size_bytes, 5);
        assert!(hit.confidence >= 80);
        assert!(hit.selected);
    }

    #[test]
    fn shared_names_are_penalised_and_not_selected() {
        let base = dirs::data_local_dir().unwrap().join("ZzqSharedName");
        std::fs::create_dir_all(&base).unwrap();
        let app = App { name: "ZzqSharedName".into(), kind: "win32".into(), ..Default::default() };
        let other = App { name: "ZzqSharedName".into(), id: "other".into(), kind: "win32".into(), ..Default::default() };
        let found = scan(&app, &[other]);
        let _ = std::fs::remove_dir_all(&base);
        let hit = found.iter().find(|l| l.path.eq_ignore_ascii_case(&base.to_string_lossy())).unwrap();
        assert!(!hit.selected);
        assert!(hit.reasons.iter().any(|r| r.starts_with("Também combina")));
    }
}
