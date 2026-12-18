//! Leftover scoring engine (pure): name normalisation, matching, veto list and
//! noisy-OR combination of independent signals.

/// Leftovers at or above this confidence are pre-selected.
pub const PRESELECT: u8 = 75;

const DROP_WORDS: &[&str] = &["x64", "x86", "amd64", "arm64", "win64", "win32", "bit"];
const PUBLISHER_NOISE: &[&str] = &[
    "inc", "corp", "corporation", "ltd", "llc", "gmbh", "software", "co", "limited", "sa", "ab", "srl",
    "technologies", "the", "company", "incorporated",
];
const STOP_TOKENS: &[&str] = &["the", "and", "for", "app", "version", "edition", "setup", "update", "installer"];

fn words(s: &str) -> Vec<String> {
    s.to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(String::from)
        .collect()
}

fn is_number(w: &str) -> bool {
    w.chars().all(|c| c.is_ascii_digit())
        || (w.len() > 1 && w.starts_with('v') && w[1..].chars().all(|c| c.is_ascii_digit()))
}

/// Significant words of a program name: lowercase, without version numbers
/// (except a leading one, as in "7-Zip") and architecture tags.
fn significant(s: &str) -> Vec<String> {
    words(s)
        .into_iter()
        .enumerate()
        .filter(|(i, w)| !(DROP_WORDS.contains(&w.as_str()) || (*i > 0 && is_number(w))))
        .map(|(_, w)| w)
        .collect()
}

/// "7-Zip 24.09 (x64)" → "7zip"
pub fn compact(s: &str) -> String {
    significant(s).concat()
}

/// "Valve Corporation" → "valve"
pub fn publisher_key(p: &str) -> String {
    words(p).into_iter().filter(|w| !PUBLISHER_NOISE.contains(&w.as_str())).collect::<Vec<_>>().concat()
}

/// How strongly `candidate` (a folder or key name) looks like `app_name`:
/// 1.0 same name, 0.6 one contains the other, 0.45 the first significant word is the whole candidate, else 0.
pub fn name_match(app_name: &str, candidate: &str) -> f32 {
    let a = compact(app_name);
    let c = compact(candidate);
    if a.is_empty() || c.is_empty() {
        return 0.0;
    }
    if a == c {
        return 1.0;
    }
    let shorter = a.len().min(c.len());
    if shorter >= 4 && (c.contains(&a) || (a.contains(&c) && c.len() * 2 >= a.len())) {
        return 0.6;
    }
    let first = significant(app_name)
        .into_iter()
        .find(|w| w.len() >= 3 && !is_number(w) && !STOP_TOKENS.contains(&w.as_str()));
    match first {
        Some(f) if f.len() >= 4 && f == c => 0.45,
        _ => 0.0,
    }
}

const PROTECTED_LAST: &[&str] = &[
    "program files", "program files (x86)", "programdata", "windows", "users", "appdata", "local", "roaming",
    "locallow", "microsoft", "common files", "windowsapps", "start menu", "programs", "startup", "desktop",
    "documents", "downloads", "temp", "packages", "system32", "syswow64", "software", "classes", "policies",
    "wow6432node", "public", "default", "onedrive",
];

/// True for locations no score may ever offer for removal.
pub fn is_vetoed(path: &str) -> bool {
    let p = path.trim().trim_end_matches('\\').to_lowercase();
    let segs: Vec<&str> = p.split('\\').filter(|s| !s.is_empty()).collect();
    let Some(last) = segs.last() else { return true };

    if segs[0].starts_with("hk") {
        // Registry: hive roots and their first level are never removed.
        if segs.len() <= 2 {
            return true;
        }
        let in_uninstall = p.contains("\\currentversion\\uninstall\\");
        if in_uninstall {
            return false;
        }
        return PROTECTED_LAST.contains(last)
            || p.contains("\\software\\microsoft\\windows")
            || p.contains("\\classes\\")
            || p.contains("\\policies\\");
    }

    // File system.
    if segs.len() == 1 {
        return true; // drive root
    }
    if segs.get(1) == Some(&"windows") {
        return true;
    }
    if segs.get(1) == Some(&"users") && segs.len() <= 3 {
        return true; // C:\Users or a profile root
    }
    PROTECTED_LAST.contains(last)
}

/// Noisy-OR: the chance that at least one independent signal is right.
pub fn combine(signals: &[f32]) -> f32 {
    1.0 - signals.iter().map(|s| 1.0 - s.clamp(0.0, 1.0)).product::<f32>()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compacts_names() {
        assert_eq!(compact("7-Zip 24.09 (x64)"), "7zip");
        assert_eq!(compact("Mozilla Firefox (x64 pt-BR)"), "mozillafirefoxptbr");
        assert_eq!(compact("Node.js 64-bit"), "nodejs");
    }

    #[test]
    fn publisher_keys() {
        assert_eq!(publisher_key("Valve Corporation"), "valve");
        assert_eq!(publisher_key("Adobe Inc."), "adobe");
    }

    #[test]
    fn matches_names() {
        assert_eq!(name_match("Adobe Acrobat Reader", "Adobe Acrobat Reader"), 1.0);
        assert_eq!(name_match("Discord", "discord"), 1.0);
        assert!(name_match("OBS Studio", "obs-studio") >= 0.6);
        assert_eq!(name_match("Steam", "Microsoft"), 0.0);
        assert_eq!(name_match("Notepad++ (64-bit x64)", "Notepad++"), 1.0);
        assert_eq!(name_match("VLC media player", "VideoLAN"), 0.0);
        assert_eq!(name_match("Git", "GitHub Desktop"), 0.0, "short names never match by containment");
    }

    #[test]
    fn vetoes_system_locations() {
        assert!(is_vetoed(r"C:\Program Files"));
        assert!(is_vetoed(r"C:\"));
        assert!(is_vetoed(r"C:\Windows\System32\foo"));
        assert!(is_vetoed(r"C:\Users\maria"));
        assert!(is_vetoed(r"C:\Users\maria\AppData\Roaming"));
        assert!(is_vetoed(r"HKLM\SOFTWARE\Microsoft"));
        assert!(is_vetoed(r"HKCU\Software\Classes"));
        assert!(is_vetoed(r"HKCU\Software"));
        assert!(!is_vetoed(r"C:\Program Files\Steam"));
        assert!(!is_vetoed(r"C:\Users\maria\AppData\Roaming\discord"));
        assert!(!is_vetoed(r"HKCU\Software\Valve"));
        assert!(!is_vetoed(r"HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Steam"));
    }

    #[test]
    fn combines_signals() {
        assert!((combine(&[0.5, 0.5]) - 0.75).abs() < 1e-6);
        assert_eq!(combine(&[]), 0.0);
    }
}
