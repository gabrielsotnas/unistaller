//! Junk cleaner rules, measuring and cleaning. Task 7 of the plan.
//!
//! Every rule points at folders that only hold caches or temporary data. Cleaning never
//! follows links or junctions, never aborts on a locked file (it is skipped and counted),
//! and keeps the rule's root folder so the owning program still finds it.
use crate::types::{CleanResult, CleanRule};
use crate::util;
use rayon::prelude::*;
use std::collections::HashSet;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

const DAY: Duration = Duration::from_secs(86_400);

/// What a file must match to be measured / removed.
#[derive(Clone, Copy)]
pub struct Filter {
    /// Only files last modified at least this long ago (files in use by an installer stay).
    pub min_age: Option<Duration>,
    /// Only files whose lowercase name passes this test.
    pub name: Option<fn(&str) -> bool>,
    /// false → only the top level of the folder, sub-folders untouched.
    pub recursive: bool,
    /// Remove sub-folders once emptied (and links found inside, without following them).
    pub remove_dirs: bool,
}

impl Filter {
    pub const ALL: Filter = Filter { min_age: None, name: None, recursive: true, remove_dirs: true };
    const OLD: Filter = Filter { min_age: Some(DAY), ..Filter::ALL };
}

pub enum Target {
    Tree(PathBuf, Filter),
    RecycleBin,
}

impl Target {
    pub fn dir(p: PathBuf) -> Target {
        Target::Tree(p, Filter::ALL)
    }
    fn exists(&self) -> bool {
        match self {
            Target::Tree(p, _) => p.is_dir(),
            Target::RecycleBin => true,
        }
    }
}

pub struct RuleDef {
    pub id: &'static str,
    pub name: &'static str,
    pub description: &'static str,
    pub category: &'static str,
    pub requires_admin: bool,
    pub targets: Vec<Target>,
    /// Lowercase process names that keep files of this rule open.
    pub processes: &'static [&'static str],
    /// Services stopped before cleaning and started again after (only those that were running).
    pub services: &'static [&'static str],
}

#[cfg(test)]
impl RuleDef {
    fn test(id: &'static str, targets: Vec<Target>) -> RuleDef {
        RuleDef {
            id, name: id, description: "", category: "Sistema", requires_admin: false,
            targets, processes: &[], services: &[],
        }
    }
}

// ---------- file walking ----------

/// Deletes everything inside `dir`, keeps `dir` itself. Returns (freed bytes, removed files, skipped files).
pub fn clean_dir(dir: &Path) -> (u64, u64, u64) {
    clean_tree(dir, &Filter::ALL)
}

/// Deletes the files under `dir` that match `f`. Returns (freed bytes, removed files, skipped files).
pub fn clean_tree(dir: &Path, f: &Filter) -> (u64, u64, u64) {
    let mut acc = (0, 0, 0);
    walk(dir, f, &mut |path, len| {
        if remove_file(path) {
            acc.0 += len;
            acc.1 += 1;
        } else {
            acc.2 += 1;
        }
    }, true);
    acc
}

/// Size and count of the files `clean_tree` would remove.
pub fn measure_tree(dir: &Path, f: &Filter) -> (u64, u64) {
    let mut acc = (0, 0);
    walk(dir, f, &mut |_, len| {
        acc.0 += len;
        acc.1 += 1;
    }, false);
    acc
}

fn walk(dir: &Path, f: &Filter, on_file: &mut dyn FnMut(&Path, u64), deleting: bool) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        // symlink_metadata: a junction / symlink is seen as a link, never as the folder it points to.
        let Ok(md) = fs::symlink_metadata(&path) else { continue };
        let ft = md.file_type();
        if ft.is_symlink() {
            if deleting && f.remove_dirs && f.name.is_none() && f.min_age.is_none() {
                // Removes the link itself; the target is untouched.
                let _ = fs::remove_dir(&path).or_else(|_| fs::remove_file(&path));
            }
            continue;
        }
        if ft.is_dir() {
            if f.recursive {
                walk(&path, f, on_file, deleting);
                if deleting && f.remove_dirs {
                    let _ = fs::remove_dir(&path); // fails harmlessly while something remains
                }
            }
            continue;
        }
        if matches(&path, &md, f) {
            on_file(&path, md.len());
        }
    }
}

fn matches(path: &Path, md: &fs::Metadata, f: &Filter) -> bool {
    if let Some(test) = f.name {
        let name = path.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
        if !test(&name) {
            return false;
        }
    }
    if let Some(min) = f.min_age {
        let old_enough = md.modified().ok()
            .and_then(|m| SystemTime::now().duration_since(m).ok())
            .is_some_and(|age| age >= min);
        if !old_enough {
            return false;
        }
    }
    true
}

fn remove_file(path: &Path) -> bool {
    match fs::remove_file(path) {
        Ok(()) => true,
        Err(e) if e.kind() == ErrorKind::PermissionDenied => {
            // Read-only attribute: clear it and try once more. A locked file still fails → skipped.
            let Ok(md) = fs::metadata(path) else { return false };
            let mut perm = md.permissions();
            if !perm.readonly() {
                return false;
            }
            #[allow(clippy::permissions_set_readonly_false)]
            perm.set_readonly(false);
            fs::set_permissions(path, perm).is_ok() && fs::remove_file(path).is_ok()
        }
        Err(_) => false,
    }
}

fn is_thumb_cache(name: &str) -> bool {
    (name.starts_with("thumbcache_") || name.starts_with("iconcache_")) && name.ends_with(".db")
}

fn is_log(name: &str) -> bool {
    name.ends_with(".log") || name.ends_with(".old") || name.ends_with(".etl")
}

fn is_memory_dump(name: &str) -> bool {
    name == "memory.dmp"
}

// ---------- rules ----------

fn env_dir(var: &str, fallback: &str) -> PathBuf {
    std::env::var_os(var).map(PathBuf::from).unwrap_or_else(|| PathBuf::from(fallback))
}

/// Cache folders of every Chromium profile under `user_data` (Default, Profile 1, …).
fn chromium(user_data: PathBuf) -> Vec<Target> {
    let mut out = vec![
        Target::dir(user_data.join("ShaderCache")),
        Target::dir(user_data.join("GrShaderCache")),
    ];
    if let Ok(entries) = fs::read_dir(&user_data) {
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if name == "Default" || name.starts_with("Profile ") || name == "Guest Profile" {
                for sub in ["Cache", "Code Cache", "GPUCache"] {
                    out.push(Target::dir(e.path().join(sub)));
                }
            }
        }
    }
    out
}

fn firefox(profiles: PathBuf) -> Vec<Target> {
    fs::read_dir(profiles).into_iter().flatten().flatten()
        .map(|e| Target::dir(e.path().join("cache2")))
        .collect()
}

pub fn rules() -> Vec<RuleDef> {
    let local = dirs::data_local_dir().unwrap_or_default();
    let roaming = dirs::data_dir().unwrap_or_default();
    let windir = env_dir("WINDIR", r"C:\Windows");
    let program_data = env_dir("ProgramData", r"C:\ProgramData");
    let wer = program_data.join(r"Microsoft\Windows\WER");
    let user_wer = local.join(r"Microsoft\Windows\WER");

    vec![
        RuleDef {
            id: "user_temp", name: "Temporários do usuário",
            description: "Arquivos que programas e instaladores deixam na sua pasta Temp (com mais de 1 dia).",
            category: "Sistema", requires_admin: false,
            targets: vec![Target::Tree(std::env::temp_dir(), Filter::OLD)],
            processes: &[], services: &[],
        },
        RuleDef {
            id: "windows_temp", name: "Temporários do Windows",
            description: "A pasta Temp do próprio Windows (com mais de 1 dia).",
            category: "Sistema", requires_admin: true,
            targets: vec![Target::Tree(windir.join("Temp"), Filter::OLD)],
            processes: &[], services: &[],
        },
        RuleDef {
            id: "windows_update", name: "Cache do Windows Update",
            description: "Atualizações já baixadas e instaladas. O Windows baixa de novo se precisar.",
            category: "Sistema", requires_admin: true,
            targets: vec![Target::dir(windir.join(r"SoftwareDistribution\Download"))],
            processes: &[], services: &["wuauserv", "bits"],
        },
        RuleDef {
            id: "delivery_optimization", name: "Otimização de Entrega",
            description: "Pedaços de atualizações guardados para compartilhar com outros PCs.",
            category: "Sistema", requires_admin: true,
            targets: vec![Target::dir(windir.join(
                r"ServiceProfiles\NetworkService\AppData\Local\Microsoft\Windows\DeliveryOptimization\Cache",
            ))],
            processes: &[], services: &["dosvc"],
        },
        RuleDef {
            id: "error_reports", name: "Relatórios de erro",
            description: "Relatórios de travamentos já enviados ou na fila do Windows.",
            category: "Sistema", requires_admin: true,
            targets: vec![
                Target::dir(wer.join("ReportArchive")),
                Target::dir(wer.join("ReportQueue")),
                Target::dir(wer.join("Temp")),
                Target::dir(user_wer.join("ReportArchive")),
                Target::dir(user_wer.join("ReportQueue")),
            ],
            processes: &[], services: &[],
        },
        RuleDef {
            id: "crash_dumps", name: "Despejos de memória",
            description: "Cópias da memória gravadas quando um programa ou o Windows travou.",
            category: "Sistema", requires_admin: true,
            targets: vec![
                Target::dir(local.join("CrashDumps")),
                Target::dir(windir.join("Minidump")),
                Target::Tree(windir.clone(), Filter { name: Some(is_memory_dump), recursive: false, remove_dirs: false, min_age: None }),
            ],
            processes: &[], services: &[],
        },
        RuleDef {
            id: "thumbnails", name: "Miniaturas",
            description: "Cache de miniaturas e ícones do Explorador. É recriado ao abrir as pastas.",
            category: "Sistema", requires_admin: false,
            targets: vec![Target::Tree(
                local.join(r"Microsoft\Windows\Explorer"),
                Filter { name: Some(is_thumb_cache), recursive: false, remove_dirs: false, min_age: None },
            )],
            processes: &[], services: &[],
        },
        RuleDef {
            id: "inet_cache", name: "Cache de internet do Windows",
            description: "Arquivos de internet temporários usados pelo Windows e por apps antigos.",
            category: "Sistema", requires_admin: false,
            targets: vec![Target::dir(local.join(r"Microsoft\Windows\INetCache"))],
            processes: &[], services: &[],
        },
        RuleDef {
            id: "windows_logs", name: "Logs do Windows",
            description: "Arquivos de registro de instalação e diagnóstico (.log, .etl).",
            category: "Sistema", requires_admin: true,
            targets: vec![Target::Tree(
                windir.join("Logs"),
                Filter { name: Some(is_log), recursive: true, remove_dirs: false, min_age: Some(DAY) },
            )],
            processes: &[], services: &[],
        },
        RuleDef {
            id: "gpu_shaders", name: "Cache de shaders da placa de vídeo",
            description: "Shaders compilados de jogos e apps. São recriados quando necessários.",
            category: "Sistema", requires_admin: false,
            targets: vec![
                Target::dir(local.join("D3DSCache")),
                Target::dir(local.join(r"NVIDIA\DXCache")),
                Target::dir(local.join(r"NVIDIA\GLCache")),
                Target::dir(local.join(r"AMD\DxCache")),
                Target::dir(local.join(r"AMD\GLCache")),
                Target::dir(local.join(r"Intel\ShaderCache")),
            ],
            processes: &[], services: &[],
        },
        RuleDef {
            id: "recycle_bin", name: "Lixeira",
            description: "Arquivos que você já mandou para a Lixeira.",
            category: "Sistema", requires_admin: false,
            targets: vec![Target::RecycleBin],
            processes: &[], services: &[],
        },
        RuleDef {
            id: "chrome", name: "Google Chrome",
            description: "Cache de páginas, código e GPU. Senhas, histórico e cookies ficam.",
            category: "Navegadores", requires_admin: false,
            targets: chromium(local.join(r"Google\Chrome\User Data")),
            processes: &["chrome.exe"], services: &[],
        },
        RuleDef {
            id: "edge", name: "Microsoft Edge",
            description: "Cache de páginas, código e GPU. Senhas, histórico e cookies ficam.",
            category: "Navegadores", requires_admin: false,
            targets: chromium(local.join(r"Microsoft\Edge\User Data")),
            processes: &["msedge.exe"], services: &[],
        },
        RuleDef {
            id: "brave", name: "Brave",
            description: "Cache de páginas, código e GPU. Senhas, histórico e cookies ficam.",
            category: "Navegadores", requires_admin: false,
            targets: chromium(local.join(r"BraveSoftware\Brave-Browser\User Data")),
            processes: &["brave.exe"], services: &[],
        },
        RuleDef {
            id: "opera", name: "Opera",
            description: "Cache de páginas, código e GPU. Senhas, histórico e cookies ficam.",
            category: "Navegadores", requires_admin: false,
            targets: vec![
                Target::dir(local.join(r"Opera Software\Opera Stable\Cache")),
                Target::dir(roaming.join(r"Opera Software\Opera Stable\Code Cache")),
                Target::dir(roaming.join(r"Opera Software\Opera Stable\GPUCache")),
            ],
            processes: &["opera.exe"], services: &[],
        },
        RuleDef {
            id: "firefox", name: "Mozilla Firefox",
            description: "Cache de páginas. Senhas, histórico e cookies ficam.",
            category: "Navegadores", requires_admin: false,
            targets: firefox(local.join(r"Mozilla\Firefox\Profiles")),
            processes: &["firefox.exe"], services: &[],
        },
        RuleDef {
            id: "discord", name: "Discord",
            description: "Imagens e código em cache. Suas mensagens ficam no servidor.",
            category: "Aplicativos", requires_admin: false,
            targets: ["Cache", "Code Cache", "GPUCache"].into_iter()
                .map(|s| Target::dir(roaming.join("discord").join(s))).collect(),
            processes: &["discord.exe"], services: &[],
        },
        RuleDef {
            id: "steam", name: "Steam",
            description: "Cache da loja e da comunidade dentro do Steam. Jogos não são afetados.",
            category: "Aplicativos", requires_admin: false,
            targets: vec![Target::dir(local.join(r"Steam\htmlcache"))],
            processes: &["steam.exe", "steamwebhelper.exe"], services: &[],
        },
    ]
}

// ---------- recycle bin ----------

fn recycle_bin_info() -> (u64, u64) {
    use windows::core::PCWSTR;
    use windows::Win32::UI::Shell::{SHQueryRecycleBinW, SHQUERYRBINFO};
    let mut info = SHQUERYRBINFO { cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32, i64Size: 0, i64NumItems: 0 };
    if unsafe { SHQueryRecycleBinW(PCWSTR::null(), &mut info) }.is_err() {
        return (0, 0);
    }
    // Braces copy the fields out of the packed struct.
    let (size, items) = ({ info.i64Size }, { info.i64NumItems });
    (size.max(0) as u64, items.max(0) as u64)
}

fn empty_recycle_bin() -> (u64, u64, u64) {
    use windows::core::PCWSTR;
    use windows::Win32::UI::Shell::{SHEmptyRecycleBinW, SHERB_NOCONFIRMATION, SHERB_NOPROGRESSUI, SHERB_NOSOUND};
    let (size, items) = recycle_bin_info();
    if items == 0 {
        return (0, 0, 0);
    }
    let flags = SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND;
    let _ = unsafe { SHEmptyRecycleBinW(None, PCWSTR::null(), flags) };
    let (size_after, items_after) = recycle_bin_info();
    (size.saturating_sub(size_after), items.saturating_sub(items_after), items_after)
}

// ---------- services and processes ----------

/// Stops the running ones among `names` and returns them, to be started again afterwards.
fn stop_services(names: &[&str]) -> Vec<String> {
    if names.is_empty() {
        return Vec::new();
    }
    let list = names.join(",");
    let running = util::powershell(&format!(
        "Get-Service -Name {list} -ErrorAction SilentlyContinue | Where-Object Status -eq 'Running' | ForEach-Object {{ $_.Name }}"
    )).unwrap_or_default();
    let running: Vec<String> = running.lines().map(str::trim).filter(|l| !l.is_empty()).map(String::from).collect();
    if !running.is_empty() {
        let _ = util::powershell(&format!("Stop-Service -Name {} -Force -ErrorAction SilentlyContinue", running.join(",")));
    }
    running
}

fn start_services(names: &[String]) {
    if !names.is_empty() {
        let _ = util::powershell(&format!("Start-Service -Name {} -ErrorAction SilentlyContinue", names.join(",")));
    }
}

fn running_processes() -> HashSet<String> {
    use sysinfo::{ProcessesToUpdate, System};
    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All, true);
    sys.processes().values().map(|p| p.name().to_string_lossy().to_lowercase()).collect()
}

// ---------- scan / clean ----------

fn measure_target(t: &Target) -> (u64, u64) {
    match t {
        Target::Tree(p, f) => measure_tree(p, f),
        Target::RecycleBin => recycle_bin_info(),
    }
}

/// Measures, in parallel, every rule that has at least one existing target.
pub fn measure_defs(defs: &[RuleDef]) -> Vec<CleanRule> {
    defs.par_iter()
        .filter(|d| d.targets.iter().any(Target::exists))
        .map(|d| {
            let (size_bytes, files) = d.targets.iter().filter(|t| t.exists()).map(measure_target)
                .fold((0, 0), |a, b| (a.0 + b.0, a.1 + b.1));
            CleanRule {
                id: d.id.into(),
                name: d.name.into(),
                description: d.description.into(),
                category: d.category.into(),
                requires_admin: d.requires_admin,
                size_bytes,
                files,
                note: None,
            }
        })
        .collect()
}

pub fn scan() -> Result<Vec<CleanRule>, String> {
    let defs = rules();
    let mut out = measure_defs(&defs);
    let running = running_processes();
    for rule in &mut out {
        let Some(def) = defs.iter().find(|d| d.id == rule.id) else { continue };
        if def.processes.iter().any(|p| running.contains(*p)) {
            rule.note = Some(if def.category == "Navegadores" {
                "Feche o navegador para limpar tudo".into()
            } else {
                "Feche o aplicativo para limpar tudo".into()
            });
        } else if def.id == "thumbnails" {
            rule.note = Some("Alguns arquivos ficam em uso pelo Explorador e são pulados".into());
        }
    }
    Ok(out)
}

pub fn clean(ids: &[String]) -> Result<CleanResult, String> {
    let admin = util::is_admin();
    let mut res = CleanResult::default();
    for def in rules().iter().filter(|d| ids.iter().any(|i| i == d.id)) {
        if def.requires_admin && !admin {
            continue; // the screen disables these without admin
        }
        let stopped = stop_services(def.services);
        for t in def.targets.iter().filter(|t| t.exists()) {
            let (freed, removed, skipped) = match t {
                Target::Tree(p, f) => clean_tree(p, f),
                Target::RecycleBin => empty_recycle_bin(),
            };
            res.freed_bytes += freed;
            res.removed_files += removed;
            res.skipped_files += skipped;
        }
        start_services(&stopped);
    }
    Ok(res)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::{File, OpenOptions};
    use std::io::Write;
    use std::os::windows::fs::OpenOptionsExt;
    use std::sync::atomic::{AtomicU32, Ordering};

    /// A fresh folder under %TEMP%, removed on drop. Tests never touch real system folders.
    struct Sandbox(PathBuf);
    impl Sandbox {
        fn new() -> Self {
            static N: AtomicU32 = AtomicU32::new(0);
            let nanos = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap().as_nanos();
            let p = std::env::temp_dir().join(format!(
                "unistaller-test-{}-{nanos}-{}", std::process::id(), N.fetch_add(1, Ordering::SeqCst)
            ));
            fs::create_dir_all(&p).unwrap();
            Sandbox(p)
        }
        fn file(&self, rel: &str, len: usize) -> PathBuf {
            let p = self.0.join(rel);
            fs::create_dir_all(p.parent().unwrap()).unwrap();
            File::create(&p).unwrap().write_all(&vec![7u8; len]).unwrap();
            p
        }
    }
    impl Drop for Sandbox {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn age(p: &Path, days: u64) {
        let f = OpenOptions::new().write(true).open(p).unwrap();
        f.set_modified(SystemTime::now() - DAY * days as u32).unwrap();
    }

    #[test]
    fn clean_dir_removes_contents_and_keeps_root() {
        let s = Sandbox::new();
        s.file("a.tmp", 100);
        s.file("sub/b.tmp", 50);
        s.file("sub/deep/c.tmp", 25);
        assert_eq!(clean_dir(&s.0), (175, 3, 0));
        assert!(s.0.is_dir(), "root must be kept");
        assert_eq!(fs::read_dir(&s.0).unwrap().count(), 0, "sub-folders removed too");
    }

    #[test]
    fn locked_file_is_skipped_and_others_removed() {
        let s = Sandbox::new();
        let locked = s.file("locked.db", 40);
        s.file("free.tmp", 60);
        s.file("sub/free2.tmp", 10);
        // share_mode(0): nobody else may open it, like an open browser cache or thumbcache.
        let _hold = OpenOptions::new().read(true).share_mode(0).open(&locked).unwrap();
        assert_eq!(clean_dir(&s.0), (70, 2, 1));
        assert!(locked.exists());
        assert!(s.0.is_dir());
    }

    #[test]
    fn read_only_files_are_removed() {
        let s = Sandbox::new();
        let p = s.file("ro.log", 30);
        let mut perm = fs::metadata(&p).unwrap().permissions();
        perm.set_readonly(true);
        fs::set_permissions(&p, perm).unwrap();
        assert_eq!(clean_dir(&s.0), (30, 1, 0));
    }

    #[test]
    fn junction_is_not_followed() {
        let s = Sandbox::new();
        let outside = Sandbox::new();
        let precious = outside.file("precious.txt", 10);
        let link = s.0.join("link");
        let ok = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"]).arg(&link).arg(&outside.0)
            .output().unwrap().status.success();
        assert!(ok, "mklink /J failed");
        s.file("junk.tmp", 5);
        assert_eq!(measure_tree(&s.0, &Filter::ALL), (5, 1), "measuring does not follow either");
        let (freed, removed, _) = clean_dir(&s.0);
        assert_eq!((freed, removed), (5, 1));
        assert!(precious.exists(), "files behind a junction must never be deleted");
        assert!(fs::symlink_metadata(&link).is_err(), "the junction itself is removed");
    }

    #[test]
    fn min_age_keeps_recent_files() {
        let s = Sandbox::new();
        let old = s.file("old.tmp", 80);
        age(&old, 3);
        let fresh = s.file("fresh.tmp", 20);
        let f = Filter::OLD;
        assert_eq!(measure_tree(&s.0, &f), (80, 1));
        assert_eq!(clean_tree(&s.0, &f), (80, 1, 0));
        assert!(fresh.exists() && !old.exists());
    }

    #[test]
    fn name_filter_and_non_recursive() {
        let s = Sandbox::new();
        s.file("thumbcache_256.db", 11);
        s.file("iconcache_32.db", 12);
        let keep = s.file("other.db", 13);
        let nested = s.file("sub/thumbcache_96.db", 14);
        let f = Filter { name: Some(is_thumb_cache), recursive: false, remove_dirs: false, min_age: None };
        assert_eq!(measure_tree(&s.0, &f), (23, 2));
        assert_eq!(clean_tree(&s.0, &f), (23, 2, 0));
        assert!(keep.exists() && nested.exists());
    }

    #[test]
    fn measure_matches_what_clean_frees() {
        let s = Sandbox::new();
        s.file("x/1.bin", 1000);
        s.file("x/y/2.bin", 2000);
        s.file("3.bin", 3);
        let (size, files) = measure_tree(&s.0, &Filter::ALL);
        let (freed, removed, _) = clean_dir(&s.0);
        assert_eq!((size, files), (freed, removed));
        assert_eq!(size, 3003);
    }

    #[test]
    fn missing_folder_is_harmless() {
        let s = Sandbox::new();
        let gone = s.0.join("nope");
        assert_eq!(clean_dir(&gone), (0, 0, 0));
        assert_eq!(measure_tree(&gone, &Filter::ALL), (0, 0));
    }

    #[test]
    fn rule_ids_are_unique_and_categories_valid() {
        let defs = rules();
        let mut ids: Vec<_> = defs.iter().map(|d| d.id).collect();
        ids.sort();
        ids.dedup();
        assert_eq!(ids.len(), defs.len());
        for d in &defs {
            assert!(["Sistema", "Navegadores", "Aplicativos"].contains(&d.category), "{}", d.id);
        }
        assert!(defs.iter().any(|d| d.id == "recycle_bin"));
        assert!(defs.iter().any(|d| d.id == "windows_update" && d.requires_admin && d.services == ["wuauserv", "bits"]));
    }

    #[test]
    fn no_rule_targets_a_root_or_profile() {
        let home = dirs::home_dir().unwrap();
        let windir = env_dir("WINDIR", r"C:\Windows");
        for d in rules() {
            for t in &d.targets {
                if let Target::Tree(p, f) = t {
                    assert!(p.parent().is_some(), "{}: drive root", d.id);
                    assert_ne!(p, &home, "{}: user profile", d.id);
                    if p == &windir {
                        assert!(f.name.is_some() && !f.recursive, "{}: Windows folder only with a name filter", d.id);
                    }
                }
            }
        }
    }

    #[test]
    fn measure_defs_drops_rules_without_targets() {
        let s = Sandbox::new();
        s.file("cache/a", 9);
        let present = RuleDef::test("present", vec![Target::dir(s.0.join("cache"))]);
        let absent = RuleDef::test("absent", vec![Target::dir(s.0.join("missing"))]);
        let out = measure_defs(&[present, absent]);
        assert_eq!(out.len(), 1);
        assert_eq!((out[0].id.as_str(), out[0].size_bytes, out[0].files), ("present", 9, 1));
    }

    /// Read-only: measures the real rules on this PC. `cargo test --lib cleaner -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn scan_real_pc_read_only() {
        for r in scan().unwrap() {
            println!("{:<24} {:>12} B {:>8} arquivos admin={} {:?}", r.id, r.size_bytes, r.files, r.requires_admin, r.note);
        }
    }

    #[test]
    fn clean_ignores_unknown_ids() {
        assert_eq!(clean(&["não-existe".to_string()]).unwrap().removed_files, 0);
    }
}
