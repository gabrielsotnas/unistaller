//! Drives, fragmentation analysis, defrag (HDD) / TRIM (SSD). Task 8 of the plan.
//!
//! Safety rule: an SSD is never defragmented. `optimize` re-detects the media
//! itself and only trusts the media the UI sent when Windows cannot tell.
use crate::types::Drive;
use crate::util;
use serde::Deserialize;

const NEED_ADMIN: &str = "Precisa de administrador. Abra o Unistaller como administrador para otimizar discos.";

/// What `Optimize-Volume` will be asked to do.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Action {
    /// `-ReTrim` (SSD).
    Trim,
    /// `-Defrag` (HDD).
    Defrag,
    /// No flag: Windows picks the right operation for the media.
    Default,
}

/// One row of the PowerShell listing, before normalisation.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawDrive {
    letter: String,
    #[serde(default)]
    label: Option<String>,
    #[serde(default)]
    fs: Option<String>,
    #[serde(default)]
    size: Option<u64>,
    #[serde(default)]
    free: Option<u64>,
    #[serde(default)]
    media: Option<String>,
    #[serde(default)]
    spindle: Option<u64>,
    #[serde(default)]
    health: Option<String>,
}

/// Accepts "C", "c", "C:", "C:\" and returns the upper-case letter. Anything else is refused,
/// which also keeps the letter safe to splice into a PowerShell script.
pub fn parse_letter(input: &str) -> Result<char, String> {
    let s = input.trim();
    let s = s.strip_suffix('\\').unwrap_or(s);
    let s = s.strip_suffix(':').unwrap_or(s);
    let mut chars = s.chars();
    match (chars.next(), chars.next()) {
        (Some(c), None) if c.is_ascii_alphabetic() => Ok(c.to_ascii_uppercase()),
        _ => Err(format!("Letra de unidade inválida: {input}")),
    }
}

/// Maps `Get-PhysicalDisk` MediaType (name or numeric enum) to "SSD" | "HDD" | "Unknown".
/// A spinning disk reports a non-zero SpindleSpeed even when MediaType is unspecified.
pub fn media_from(media_type: Option<&str>, spindle: Option<u64>) -> &'static str {
    match media_type.map(|m| m.trim().to_ascii_uppercase()).as_deref() {
        Some("SSD") | Some("4") | Some("SCM") | Some("5") => "SSD",
        Some("HDD") | Some("3") => "HDD",
        _ => match spindle {
            Some(n) if n > 0 && n != u32::MAX as u64 => "HDD",
            _ => "Unknown",
        },
    }
}

/// Health status (name or numeric enum) → Portuguese label for the UI.
pub fn health_label(status: Option<&str>) -> String {
    match status.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        Some("healthy") | Some("0") => "Saudável",
        Some("warning") | Some("1") => "Atenção",
        Some("unhealthy") | Some("2") => "Com falhas",
        _ => "Desconhecido",
    }
    .to_string()
}

/// Parses the JSON the listing script prints. PowerShell prints nothing for an empty
/// list and a bare object (not an array) for a single item; both are handled.
pub fn parse_drives(json: &str) -> Result<Vec<Drive>, String> {
    let json = json.trim();
    if json.is_empty() {
        return Ok(Vec::new());
    }
    let raws: Vec<RawDrive> = if json.starts_with('[') {
        serde_json::from_str(json)
    } else {
        serde_json::from_str::<RawDrive>(json).map(|r| vec![r])
    }
    .map_err(|e| format!("Resposta inesperada ao listar discos: {e}"))?;

    let mut drives: Vec<Drive> = raws
        .into_iter()
        .filter_map(|r| {
            let letter = parse_letter(&r.letter).ok()?;
            Some(Drive {
                letter: letter.to_string(),
                label: r.label.unwrap_or_default().trim().to_string(),
                fs: r.fs.unwrap_or_default().trim().to_string(),
                size: r.size.unwrap_or(0),
                free: r.free.unwrap_or(0),
                media: media_from(r.media.as_deref(), r.spindle).to_string(),
                health: health_label(r.health.as_deref()),
            })
        })
        .filter(|d| d.size > 0)
        .collect();
    drives.sort_by(|a, b| a.letter.cmp(&b.letter));
    Ok(drives)
}

/// Decides the operation. The media Windows reports (`detected`) always wins;
/// `requested` (what the UI showed) only matters when Windows says "Unknown",
/// and even then it can never force a defrag: an unknown disk gets the default.
pub fn plan_optimize(requested: &str, detected: &str) -> Result<Action, String> {
    let requested = match requested.trim().to_ascii_uppercase().as_str() {
        "SSD" => "SSD",
        "HDD" => "HDD",
        "UNKNOWN" | "" => "Unknown",
        other => return Err(format!("Tipo de mídia inválido: {other}")),
    };
    Ok(match (detected, requested) {
        ("SSD", _) => Action::Trim,
        ("HDD", _) => Action::Defrag,
        (_, "SSD") => Action::Trim,
        _ => Action::Default,
    })
}

pub fn optimize_script(letter: char, action: Action) -> String {
    let flag = match action {
        Action::Trim => " -ReTrim",
        Action::Defrag => " -Defrag",
        Action::Default => "",
    };
    format!("Optimize-Volume -DriveLetter {letter}{flag} -ErrorAction Stop")
}

pub fn analyze_script(letter: char) -> String {
    format!(
        "$v = Get-CimInstance Win32_Volume -Filter \"DriveLetter='{letter}:'\"; \
         if (-not $v) {{ [Console]::Error.WriteLine('Unidade não encontrada'); exit 1 }}; \
         $r = Invoke-CimMethod -InputObject $v -MethodName DefragAnalysis; \
         if ($r.ReturnValue -ne 0) {{ [Console]::Error.WriteLine(\"DefragAnalysis ReturnValue $($r.ReturnValue)\"); exit 1 }}; \
         [int]$r.DefragAnalysis.FilePercentFragmentation"
    )
}

/// The last number PowerShell printed, clamped to 0..=100.
pub fn parse_fragmentation(out: &str) -> Result<u32, String> {
    out.lines()
        .rev()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .and_then(|l| l.parse::<f64>().ok())
        .filter(|v| v.is_finite())
        .map(|v| v.clamp(0.0, 100.0).round() as u32)
        .ok_or_else(|| "Não foi possível ler o resultado da análise.".to_string())
}

/// Turns PowerShell's error text into something the user can act on.
pub fn friendly_error(stderr: &str) -> String {
    let low = stderr.to_lowercase();
    if low.contains("access denied")
        || low.contains("acesso negado")
        || low.contains("permissiondenied")
        || low.contains("0x80070005")
        || low.contains("returnvalue 1")
    {
        return NEED_ADMIN.to_string();
    }
    if low.contains("not supported") || low.contains("não é suportad") || low.contains("nao e suportad") {
        return "Esta unidade não suporta essa otimização.".to_string();
    }
    let first = stderr.lines().map(str::trim).find(|l| !l.is_empty()).unwrap_or("erro desconhecido");
    format!("Falha ao otimizar: {first}")
}

const LIST_SCRIPT: &str = r#"
$disk = @{}; Get-Partition -ErrorAction SilentlyContinue | Where-Object DriveLetter | ForEach-Object { $disk[[string]$_.DriveLetter] = [string]$_.DiskNumber }
$pd = @{}; Get-PhysicalDisk -ErrorAction SilentlyContinue | ForEach-Object { $pd[[string]$_.DeviceId] = $_ }
$out = @(Get-Volume | Where-Object { $_.DriveLetter -and [string]$_.DriveType -ne 'CD-ROM' -and [string]$_.DriveType -ne '5' } | ForEach-Object {
  $l = [string]$_.DriveLetter; $p = $null
  if ($disk.ContainsKey($l) -and $pd.ContainsKey($disk[$l])) { $p = $pd[$disk[$l]] }
  [pscustomobject]@{
    letter = $l; label = [string]$_.FileSystemLabel; fs = [string]$_.FileSystem
    size = [uint64]$_.Size; free = [uint64]$_.SizeRemaining
    media = $(if ($p) { [string]$p.MediaType } else { $null })
    spindle = $(if ($p -and $p.SpindleSpeed -ne $null) { [uint64]$p.SpindleSpeed } else { $null })
    health = [string]$_.HealthStatus
  }
})
ConvertTo-Json -InputObject $out -Compress
"#;

pub fn list_drives() -> Result<Vec<Drive>, String> {
    let out = util::powershell(LIST_SCRIPT).map_err(|e| format!("Não foi possível listar os discos: {e}"))?;
    parse_drives(&out)
}

fn detect_media(letter: char) -> String {
    list_drives()
        .ok()
        .and_then(|ds| ds.into_iter().find(|d| d.letter.starts_with(letter)))
        .map(|d| d.media)
        .unwrap_or_else(|| "Unknown".to_string())
}

/// Fragmentation % of a hard disk. SSDs are refused: the number is meaningless for them.
pub fn analyze(letter: &str) -> Result<u32, String> {
    let l = parse_letter(letter)?;
    if detect_media(l) == "SSD" {
        return Err("SSD não fragmenta como um HD: use Otimizar (TRIM).".to_string());
    }
    if !util::is_admin() {
        return Err(NEED_ADMIN.to_string());
    }
    let out = util::powershell(&analyze_script(l)).map_err(|e| friendly_error(&e))?;
    parse_fragmentation(&out)
}

pub fn optimize(letter: &str, media: &str) -> Result<(), String> {
    let l = parse_letter(letter)?;
    let action = plan_optimize(media, &detect_media(l))?;
    if !util::is_admin() {
        return Err(NEED_ADMIN.to_string());
    }
    util::powershell(&optimize_script(l, action)).map(|_| ()).map_err(|e| friendly_error(&e))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn letter_accepts_common_forms() {
        for s in ["C", "c", "C:", "c:\\", " D: "] {
            assert!(parse_letter(s).is_ok(), "{s}");
        }
        assert_eq!(parse_letter("c:").unwrap(), 'C');
    }

    #[test]
    fn letter_rejects_injection_and_junk() {
        for s in ["", "CD", "1", "C; rm", "C:\\x", "Ç", "$"] {
            assert!(parse_letter(s).is_err(), "{s}");
        }
    }

    #[test]
    fn media_by_name_and_number() {
        assert_eq!(media_from(Some("SSD"), Some(0)), "SSD");
        assert_eq!(media_from(Some("4"), None), "SSD");
        assert_eq!(media_from(Some("SCM"), None), "SSD");
        assert_eq!(media_from(Some("HDD"), None), "HDD");
        assert_eq!(media_from(Some("3"), None), "HDD");
    }

    #[test]
    fn media_unspecified_uses_spindle() {
        assert_eq!(media_from(Some("Unspecified"), Some(7200)), "HDD");
        assert_eq!(media_from(Some("0"), Some(0)), "Unknown");
        assert_eq!(media_from(None, None), "Unknown");
        // 0xFFFFFFFF means "unknown speed", not a spinning disk.
        assert_eq!(media_from(Some("Unspecified"), Some(u32::MAX as u64)), "Unknown");
    }

    #[test]
    fn health_labels() {
        assert_eq!(health_label(Some("Healthy")), "Saudável");
        assert_eq!(health_label(Some("1")), "Atenção");
        assert_eq!(health_label(Some("Unhealthy")), "Com falhas");
        assert_eq!(health_label(None), "Desconhecido");
    }

    #[test]
    fn never_defrag_a_detected_ssd() {
        for req in ["SSD", "HDD", "Unknown"] {
            assert_eq!(plan_optimize(req, "SSD").unwrap(), Action::Trim, "{req}");
        }
    }

    #[test]
    fn hdd_defrags_and_unknown_never_forces_defrag() {
        assert_eq!(plan_optimize("HDD", "HDD").unwrap(), Action::Defrag);
        assert_eq!(plan_optimize("HDD", "Unknown").unwrap(), Action::Default);
        assert_eq!(plan_optimize("Unknown", "Unknown").unwrap(), Action::Default);
        assert_eq!(plan_optimize("SSD", "Unknown").unwrap(), Action::Trim);
        assert!(plan_optimize("rm -rf", "HDD").is_err());
    }

    #[test]
    fn scripts_use_the_right_flag() {
        assert_eq!(optimize_script('C', Action::Trim), "Optimize-Volume -DriveLetter C -ReTrim -ErrorAction Stop");
        assert_eq!(optimize_script('D', Action::Defrag), "Optimize-Volume -DriveLetter D -Defrag -ErrorAction Stop");
        assert_eq!(optimize_script('E', Action::Default), "Optimize-Volume -DriveLetter E -ErrorAction Stop");
        assert!(analyze_script('D').contains("DriveLetter='D:'"));
    }

    #[test]
    fn parses_array_single_and_empty() {
        let arr = r#"[{"letter":"D","label":"Dados","fs":"NTFS","size":100,"free":40,"media":"HDD","spindle":7200,"health":"Healthy"},
                      {"letter":"C","label":"","fs":"NTFS","size":200,"free":50,"media":"SSD","spindle":0,"health":"Healthy"}]"#;
        let d = parse_drives(arr).unwrap();
        assert_eq!(d.len(), 2);
        assert_eq!(d[0].letter, "C");
        assert_eq!(d[0].media, "SSD");
        assert_eq!(d[1].media, "HDD");
        assert_eq!(d[1].health, "Saudável");

        let one = r#"{"letter":"C","label":null,"fs":"NTFS","size":10,"free":5,"media":null,"spindle":null,"health":"Warning"}"#;
        let d = parse_drives(one).unwrap();
        assert_eq!(d[0].media, "Unknown");
        assert_eq!(d[0].health, "Atenção");
        assert_eq!(d[0].label, "");

        assert!(parse_drives("").unwrap().is_empty());
        assert!(parse_drives("[]").unwrap().is_empty());
    }

    #[test]
    fn drops_bad_letters_and_zero_size() {
        let j = r#"[{"letter":"??","size":10},{"letter":"E","size":0},{"letter":"F","size":5}]"#;
        let d = parse_drives(j).unwrap();
        assert_eq!(d.len(), 1);
        assert_eq!(d[0].letter, "F");
    }

    #[test]
    fn fragmentation_parsing() {
        assert_eq!(parse_fragmentation("12\r\n").unwrap(), 12);
        assert_eq!(parse_fragmentation("aviso\n 7.6 \n").unwrap(), 8);
        assert_eq!(parse_fragmentation("250").unwrap(), 100);
        assert!(parse_fragmentation("").is_err());
        assert!(parse_fragmentation("abc").is_err());
    }

    #[test]
    fn friendly_errors() {
        assert_eq!(friendly_error("Access denied"), NEED_ADMIN);
        assert_eq!(friendly_error("DefragAnalysis ReturnValue 1"), NEED_ADMIN);
        assert!(friendly_error("The operation is not supported").contains("não suporta"));
        assert_eq!(friendly_error("\nboom\nmore"), "Falha ao otimizar: boom");
    }
}
