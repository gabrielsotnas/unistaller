//! Shared data contracts between the engine modules and the UI.
//! Every struct serialises to camelCase; `src/api.ts` mirrors these.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub is_admin: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct App {
    pub id: String,
    pub name: String,
    pub publisher: Option<String>,
    pub version: Option<String>,
    /// Raw `yyyymmdd` as Windows stores it.
    pub install_date: Option<String>,
    pub size_bytes: Option<u64>,
    pub install_location: Option<String>,
    pub uninstall_string: Option<String>,
    pub quiet_uninstall_string: Option<String>,
    pub display_icon: Option<String>,
    /// "win32" or "store".
    pub kind: String,
    /// Full key path, e.g. `HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\{GUID}` (64-bit view)
    /// or `HKLM32\...` for the 32-bit view.
    pub registry_key: Option<String>,
    pub package_full_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UninstallResult {
    pub exit_code: Option<i32>,
    pub still_installed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Leftover {
    pub id: String,
    /// "folder" | "file" | "key" | "value"
    pub kind: String,
    pub path: String,
    pub value_name: Option<String>,
    pub size_bytes: u64,
    /// 0..=100
    pub confidence: u8,
    pub reasons: Vec<String>,
    pub selected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpSummary {
    pub id: String,
    pub app_name: String,
    /// RFC 3339
    pub date: String,
    pub item_count: usize,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanRule {
    pub id: String,
    pub name: String,
    pub description: String,
    /// "Sistema" | "Navegadores" | "Aplicativos"
    pub category: String,
    pub requires_admin: bool,
    pub size_bytes: u64,
    pub files: u64,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CleanResult {
    pub freed_bytes: u64,
    pub removed_files: u64,
    pub skipped_files: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Drive {
    pub letter: String,
    pub label: String,
    pub fs: String,
    pub size: u64,
    pub free: u64,
    /// "SSD" | "HDD" | "Unknown"
    pub media: String,
    pub health: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupItem {
    pub id: String,
    pub name: String,
    pub command: String,
    /// Human label of where it lives, e.g. "Registro (usuário)" or "Pasta Inicializar".
    pub location: String,
    /// "user" | "machine"
    pub scope: String,
    pub enabled: bool,
    pub target_exists: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RestorePoint {
    /// "created" (new point now) | "recent" (Windows kept the one from the last 24 h)
    pub status: String,
    /// When the point that protects this uninstall was made (ISO 8601, local time).
    pub date: Option<String>,
}
