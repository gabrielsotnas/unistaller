//! Reversible removal. Files and folders are moved into
//! `data_dir/quarantine/<op>/`, registry keys are exported to `.reg` before
//! deletion, and registry values are saved byte for byte. Restore undoes it all.
use crate::types::{Leftover, OpSummary};
use crate::util::{data_dir, dir_size, hidden, reg};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use winreg::enums::RegType;
use winreg::RegValue;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Manifest {
    id: String,
    app_name: String,
    date: String,
    items: Vec<Item>,
    total_bytes: u64,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Item {
    kind: String,
    original: String,
    stored: Option<String>,
    value_name: Option<String>,
    value_type: Option<u32>,
    value_data: Option<Vec<u8>>,
}

fn root() -> PathBuf {
    data_dir().join("quarantine")
}

fn summary(m: &Manifest) -> OpSummary {
    OpSummary { id: m.id.clone(), app_name: m.app_name.clone(), date: m.date.clone(), item_count: m.items.len(), total_bytes: m.total_bytes }
}

fn reg_exe(args: &[&str]) -> Result<(), String> {
    let out = hidden("reg.exe").args(args).output().map_err(|e| e.to_string())?;
    if out.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

pub fn quarantine(app_name: &str, items: &[Leftover]) -> Result<OpSummary, String> {
    quarantine_in(&root(), app_name, items)
}

fn quarantine_in(base: &Path, app_name: &str, items: &[Leftover]) -> Result<OpSummary, String> {
    let now = chrono::Local::now();
    let id = now.format("%Y%m%d-%H%M%S-%3f").to_string();
    let dir = base.join(&id);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut m = Manifest { id, app_name: app_name.into(), date: now.to_rfc3339(), items: Vec::new(), total_bytes: 0 };
    let mut errors = Vec::new();

    for (i, it) in items.iter().enumerate() {
        // Second line of defence: protected locations are refused here too, not only in the scan.
        if it.kind != "value" && crate::score::is_vetoed(&it.path) {
            errors.push(format!("{}: local protegido, não foi removido", it.path));
            continue;
        }
        let result: Result<Item, String> = match it.kind.as_str() {
            "folder" | "file" => {
                let src = Path::new(&it.path);
                if !src.exists() {
                    continue;
                }
                let size = dir_size(src);
                let dst = dir.join(i.to_string());
                move_path(src, &dst).map(|_| {
                    m.total_bytes += size;
                    Item { kind: it.kind.clone(), original: it.path.clone(), stored: Some(dst.to_string_lossy().into()), value_name: None, value_type: None, value_data: None }
                })
            }
            "key" => {
                let file = dir.join(format!("{i}.reg"));
                let key = reg::for_reg_exe(&it.path);
                reg_exe(&["export", &key, &file.to_string_lossy(), "/y", "/reg:64"])
                    .and_then(|_| reg_exe(&["delete", &key, "/f", "/reg:64"]))
                    .map(|_| Item { kind: "key".into(), original: it.path.clone(), stored: Some(file.to_string_lossy().into()), value_name: None, value_type: None, value_data: None })
            }
            "value" => {
                let name = it.value_name.clone().unwrap_or_default();
                reg::open(&it.path, true).map_err(|e| e.to_string()).and_then(|k| {
                    let v = k.get_raw_value(&name).map_err(|e| e.to_string())?;
                    k.delete_value(&name).map_err(|e| e.to_string())?;
                    Ok(Item { kind: "value".into(), original: it.path.clone(), stored: None, value_name: Some(name), value_type: Some(v.vtype as u32), value_data: Some(v.bytes) })
                })
            }
            other => Err(format!("tipo desconhecido: {other}")),
        };
        match result {
            Ok(item) => m.items.push(item),
            Err(e) => errors.push(format!("{}: {}", it.path, friendly(&e))),
        }
    }

    if m.items.is_empty() {
        let _ = std::fs::remove_dir_all(&dir);
        return Err(if errors.is_empty() { "Nada para remover.".into() } else { errors.join("\n") });
    }
    write_manifest(&dir, &m)?;
    if !errors.is_empty() {
        return Err(format!("Parte foi removida, mas {} item(ns) falharam:\n{}", errors.len(), errors.join("\n")));
    }
    Ok(summary(&m))
}

fn friendly(e: &str) -> String {
    let l = e.to_lowercase();
    if l.contains("denied") || l.contains("negado") || l.contains("os error 5") {
        "acesso negado (abra o Unistaller como administrador)".into()
    } else if l.contains("os error 32") || l.contains("being used") {
        "em uso por outro programa".into()
    } else {
        e.to_string()
    }
}

fn write_manifest(dir: &Path, m: &Manifest) -> Result<(), String> {
    std::fs::write(dir.join("manifest.json"), serde_json::to_vec_pretty(m).unwrap()).map_err(|e| e.to_string())
}

fn read_manifest(dir: &Path) -> Result<Manifest, String> {
    let s = std::fs::read(dir.join("manifest.json")).map_err(|e| e.to_string())?;
    serde_json::from_slice(&s).map_err(|e| e.to_string())
}

/// Rename, or copy then remove when the rename fails (another volume).
fn move_path(src: &Path, dst: &Path) -> Result<(), String> {
    if let Some(parent) = dst.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    if std::fs::rename(src, dst).is_ok() {
        return Ok(());
    }
    copy_then_remove(src, dst)
}

fn copy_then_remove(src: &Path, dst: &Path) -> Result<(), String> {
    if src.is_file() {
        std::fs::copy(src, dst).map_err(|e| e.to_string())?;
        return std::fs::remove_file(src).map_err(|e| e.to_string());
    }
    for entry in walkdir::WalkDir::new(src) {
        let entry = entry.map_err(|e| e.to_string())?;
        let rel = entry.path().strip_prefix(src).unwrap();
        let target = dst.join(rel);
        if entry.file_type().is_dir() {
            std::fs::create_dir_all(&target).map_err(|e| e.to_string())?;
        } else {
            std::fs::copy(entry.path(), &target).map_err(|e| e.to_string())?;
        }
    }
    std::fs::remove_dir_all(src).map_err(|e| e.to_string())
}

pub fn list_ops() -> Result<Vec<OpSummary>, String> {
    let mut ops: Vec<OpSummary> = std::fs::read_dir(root())
        .map(|rd| rd.flatten().filter_map(|e| read_manifest(&e.path()).ok()).map(|m| summary(&m)).collect())
        .unwrap_or_default();
    ops.sort_by(|a, b| b.date.cmp(&a.date));
    Ok(ops)
}

fn op_dir(base: &Path, id: &str) -> Result<PathBuf, String> {
    if id.is_empty() || id.contains(['\\', '/', '.']) {
        return Err("Operação inválida.".into());
    }
    Ok(base.join(id))
}

pub fn restore(op_id: &str) -> Result<(), String> {
    restore_in(&root(), op_id)
}

fn restore_in(base: &Path, op_id: &str) -> Result<(), String> {
    let dir = op_dir(base, op_id)?;
    let mut m = read_manifest(&dir)?;
    let mut failed = Vec::new();
    let mut errors = Vec::new();
    for item in m.items.drain(..).rev() {
        let r = match item.kind.as_str() {
            "folder" | "file" => {
                let original = Path::new(&item.original);
                if original.exists() {
                    Err("já existe algo nesse lugar".to_string())
                } else {
                    move_path(Path::new(item.stored.as_deref().unwrap_or_default()), original)
                }
            }
            "key" => reg_exe(&["import", item.stored.as_deref().unwrap_or_default(), "/reg:64"]),
            "value" => reg::split(&item.original)
                .ok_or_else(|| "chave inválida".to_string())
                .and_then(|(hive, view, sub)| {
                    let (k, _) = winreg::RegKey::predef(hive)
                        .create_subkey_with_flags(sub, winreg::enums::KEY_ALL_ACCESS | view)
                        .map_err(|e| e.to_string())?;
                    let vtype = reg_type(item.value_type.unwrap_or(1));
                    k.set_raw_value(item.value_name.as_deref().unwrap_or(""), &RegValue { bytes: item.value_data.clone().unwrap_or_default(), vtype })
                        .map_err(|e| e.to_string())
                }),
            _ => Ok(()),
        };
        if let Err(e) = r {
            errors.push(format!("{}: {}", item.original, friendly(&e)));
            failed.push(item);
        }
    }
    if failed.is_empty() {
        let _ = std::fs::remove_dir_all(&dir);
        Ok(())
    } else {
        failed.reverse();
        m.items = failed;
        write_manifest(&dir, &m)?;
        Err(format!("Não foi possível restaurar tudo:\n{}", errors.join("\n")))
    }
}

fn reg_type(v: u32) -> RegType {
    use RegType::*;
    match v {
        0 => REG_NONE, 1 => REG_SZ, 2 => REG_EXPAND_SZ, 3 => REG_BINARY, 4 => REG_DWORD, 5 => REG_DWORD_BIG_ENDIAN,
        6 => REG_LINK, 7 => REG_MULTI_SZ, 8 => REG_RESOURCE_LIST, 9 => REG_FULL_RESOURCE_DESCRIPTOR,
        10 => REG_RESOURCE_REQUIREMENTS_LIST, 11 => REG_QWORD, _ => REG_BINARY,
    }
}

pub fn purge(op_id: &str) -> Result<(), String> {
    let dir = op_dir(&root(), op_id)?;
    std::fs::remove_dir_all(dir).map_err(|e| friendly(&e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(path: &Path) -> Leftover {
        Leftover { id: "lf-0".into(), kind: "folder".into(), path: path.to_string_lossy().into(), value_name: None, size_bytes: 0, confidence: 90, reasons: vec![], selected: true }
    }

    #[test]
    fn quarantine_then_restore_round_trips_a_folder() {
        let work = tempfile::tempdir().unwrap();
        let base = tempfile::tempdir().unwrap();
        let src = work.path().join("App");
        std::fs::create_dir_all(src.join("sub")).unwrap();
        std::fs::write(src.join("sub").join("a.txt"), b"conteudo").unwrap();

        let op = quarantine_in(base.path(), "App", &[folder(&src)]).unwrap();
        assert!(!src.exists());
        assert_eq!(op.total_bytes, 8);
        assert_eq!(op.item_count, 1);

        restore_in(base.path(), &op.id).unwrap();
        assert_eq!(std::fs::read(src.join("sub").join("a.txt")).unwrap(), b"conteudo");
        assert!(!base.path().join(&op.id).exists());
    }

    #[test]
    fn copy_then_remove_moves_folders_across_volumes() {
        let work = tempfile::tempdir().unwrap();
        let src = work.path().join("src");
        std::fs::create_dir_all(src.join("d")).unwrap();
        std::fs::write(src.join("d").join("f.bin"), [1u8, 2, 3]).unwrap();
        let dst = work.path().join("dst");
        copy_then_remove(&src, &dst).unwrap();
        assert!(!src.exists());
        assert_eq!(std::fs::read(dst.join("d").join("f.bin")).unwrap(), vec![1, 2, 3]);
    }

    #[test]
    fn restore_refuses_to_overwrite() {
        let work = tempfile::tempdir().unwrap();
        let base = tempfile::tempdir().unwrap();
        let src = work.path().join("App");
        std::fs::create_dir_all(&src).unwrap();
        let op = quarantine_in(base.path(), "App", &[folder(&src)]).unwrap();
        std::fs::create_dir_all(&src).unwrap(); // reinstalled meanwhile
        assert!(restore_in(base.path(), &op.id).is_err());
        assert!(base.path().join(&op.id).join("manifest.json").exists(), "kept for a later retry");
    }

    #[test]
    fn refuses_protected_paths() {
        let base = tempfile::tempdir().unwrap();
        // A drive letter that does not exist: the guard is tested without going near real system folders.
        let err = quarantine_in(base.path(), "X", &[folder(Path::new(r"Q:\Windows\Unistaller-test"))]).unwrap_err();
        assert!(err.contains("protegido"));
    }

    #[test]
    fn rejects_path_traversal_ids() {
        assert!(op_dir(Path::new("C:\\q"), "..\\x").is_err());
    }
}
