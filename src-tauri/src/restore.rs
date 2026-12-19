//! Windows System Restore point before an uninstall, as Revo offers.
//! Only the cached app name reaches PowerShell, and only after `description` strips it.
use crate::types::RestorePoint;
use crate::util::powershell;

const MAX_NAME: usize = 64;

/// "Unistaller: <name>" with only letters, digits, spaces and `.-_()+` kept, so it is
/// safe inside a single-quoted PowerShell string.
pub fn description(name: &str) -> String {
    let kept: String = name.chars().filter(|c| c.is_alphanumeric() || " .-_()+".contains(*c)).collect();
    let clean = kept.split_whitespace().collect::<Vec<_>>().join(" ");
    format!("Unistaller: {}", clean.chars().take(MAX_NAME).collect::<String>())
}

/// Reads the `status|date` line the script prints; anything else is an error.
pub fn parse(out: &str) -> Result<RestorePoint, String> {
    out.lines()
        .filter_map(|l| l.trim().split_once('|'))
        .find(|(s, d)| (*s == "created" || *s == "recent") && !d.is_empty())
        .map(|(s, d)| RestorePoint { status: s.to_string(), date: Some(d.to_string()) })
        .ok_or_else(|| "O Windows não confirmou o ponto de restauração.".to_string())
}

/// Creates a restore point. Windows makes at most one every 24 h; then the newest
/// existing one is reported as "recent". Fails when System Restore is off.
pub fn create(app_name: &str) -> Result<RestorePoint, String> {
    let script = format!(
        "$last={{Get-ComputerRestorePoint -ErrorAction SilentlyContinue | Sort-Object SequenceNumber | Select-Object -Last 1}};\
         $b=& $last;\
         Checkpoint-Computer -Description '{}' -RestorePointType APPLICATION_UNINSTALL -ErrorAction Stop -WarningAction SilentlyContinue;\
         $a=& $last;\
         if(-not $a){{'none|'}}else{{$d=$a.ConvertToDateTime($a.CreationTime).ToString('s');\
         if(-not $b -or $a.SequenceNumber -ne $b.SequenceNumber){{'created|'+$d}}else{{'recent|'+$d}}}}",
        description(app_name)
    );
    let out = powershell(&script).map_err(|e| {
        format!("Não foi possível criar o ponto de restauração. A Restauração do Sistema pode estar desligada no disco do Windows.\n{e}")
    })?;
    parse(&out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn description_strips_shell_chars() {
        assert_eq!(description("Foo'; Remove-Item C:\\ $(x) `y\""), "Unistaller: Foo Remove-Item C (x) y");
        assert_eq!(description("Café 2.0 (x64) + C++_tools"), "Unistaller: Café 2.0 (x64) + C++_tools");
    }

    #[test]
    fn description_drops_typographic_quotes_and_controls() {
        // PowerShell closes single-quoted strings on ‘ ’ ‚ ‛ too.
        assert_eq!(description("A\u{2018}B\u{2019}C\u{201A}D\u{201B}E\u{200B}F\nG"), "Unistaller: ABCDEFG");
    }

    #[test]
    fn description_truncates() {
        let d = description(&"a".repeat(200));
        assert_eq!(d.chars().count(), "Unistaller: ".len() + 64);
    }

    #[test]
    fn parse_created() {
        let r = parse("created|2026-12-18T21:40:00\r\n").unwrap();
        assert_eq!(r.status, "created");
        assert_eq!(r.date.as_deref(), Some("2026-12-18T21:40:00"));
    }

    #[test]
    fn parse_recent() {
        let r = parse("WARNING: something\r\nrecent|2026-12-18T08:00:00\r\n").unwrap();
        assert_eq!(r.status, "recent");
        assert_eq!(r.date.as_deref(), Some("2026-12-18T08:00:00"));
    }

    #[test]
    fn parse_garbage_errs() {
        assert!(parse("").is_err());
        assert!(parse("none|").is_err());
    }
}
