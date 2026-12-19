//! Tauri entry: command wiring only. Engine logic lives in the modules below;
//! each module owns its file and its contract in `types.rs`.
mod apps;
mod cleaner;
mod disk;
mod icons;
mod leftovers;
mod quarantine;
mod restore;
mod score;
mod startup;
mod types;
mod uninstall;
mod util;

use std::collections::HashMap;
use std::sync::Mutex;
use tauri::State;
use types::*;

/// Last listed apps by id, so commands can take an id instead of a whole App.
#[derive(Default)]
pub struct AppCache(pub Mutex<HashMap<String, App>>);

/// Last leftover scan per app id. Removal only accepts ids from here, so the UI
/// can never ask the (admin) backend to move an arbitrary path.
#[derive(Default)]
pub struct LeftoverCache(pub Mutex<HashMap<String, (String, Vec<Leftover>)>>);

async fn blocking<T, F>(f: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

fn cached(cache: &State<'_, AppCache>, id: &str) -> Result<App, String> {
    cache.0.lock().unwrap().get(id).cloned()
        .ok_or_else(|| "Programa não encontrado. Atualize a lista.".to_string())
}

#[tauri::command]
fn system_info() -> SystemInfo {
    SystemInfo { is_admin: util::is_admin() }
}

// ---- Programas / Sobras / Histórico ----

#[tauri::command]
async fn list_apps(cache: State<'_, AppCache>) -> Result<Vec<App>, String> {
    let list = blocking(apps::list_apps).await?;
    let mut map = cache.0.lock().unwrap();
    map.clear();
    for a in &list {
        map.insert(a.id.clone(), a.clone());
    }
    Ok(list)
}

#[tauri::command]
async fn get_icons(ids: Vec<String>, cache: State<'_, AppCache>) -> Result<HashMap<String, String>, String> {
    let apps: Vec<App> = {
        let m = cache.0.lock().unwrap();
        ids.iter().filter_map(|i| m.get(i).cloned()).collect()
    };
    blocking(move || icons::get_icons(&apps)).await
}

#[tauri::command]
async fn uninstall_app(id: String, silent: bool, cache: State<'_, AppCache>) -> Result<UninstallResult, String> {
    let app = cached(&cache, &id)?;
    blocking(move || uninstall::run(&app, silent)).await
}

/// Restore point named after the cached app; the UI only sends the id.
#[tauri::command]
async fn create_restore_point(id: String, cache: State<'_, AppCache>) -> Result<RestorePoint, String> {
    let app = cached(&cache, &id)?;
    blocking(move || restore::create(&app.name)).await
}

#[tauri::command]
async fn scan_leftovers(id: String, cache: State<'_, AppCache>, found: State<'_, LeftoverCache>) -> Result<Vec<Leftover>, String> {
    let app = cached(&cache, &id)?;
    let others: Vec<App> = cache.0.lock().unwrap().values().filter(|a| a.id != id).cloned().collect();
    let name = app.name.clone();
    let list = blocking(move || Ok(leftovers::scan(&app, &others))).await?;
    found.0.lock().unwrap().insert(id, (name, list.clone()));
    Ok(list)
}

#[tauri::command]
async fn remove_leftovers(id: String, item_ids: Vec<String>, found: State<'_, LeftoverCache>) -> Result<OpSummary, String> {
    let (app_name, items) = {
        let mut map = found.0.lock().unwrap();
        let (name, list) = map.remove(&id).ok_or("Procure as sobras de novo antes de remover.")?;
        let chosen: Vec<Leftover> = list.into_iter().filter(|l| item_ids.contains(&l.id)).collect();
        (name, chosen)
    };
    blocking(move || quarantine::quarantine(&app_name, &items)).await
}

#[tauri::command]
async fn list_history() -> Result<Vec<OpSummary>, String> {
    blocking(quarantine::list_ops).await
}

#[tauri::command]
async fn restore_op(id: String) -> Result<(), String> {
    blocking(move || quarantine::restore(&id)).await
}

#[tauri::command]
async fn purge_op(id: String) -> Result<(), String> {
    blocking(move || quarantine::purge(&id)).await
}

// ---- Limpeza ----

#[tauri::command]
async fn scan_cleaner() -> Result<Vec<CleanRule>, String> {
    blocking(cleaner::scan).await
}

#[tauri::command]
async fn run_cleaner(ids: Vec<String>) -> Result<CleanResult, String> {
    blocking(move || cleaner::clean(&ids)).await
}

// ---- Disco ----

#[tauri::command]
async fn list_drives() -> Result<Vec<Drive>, String> {
    blocking(disk::list_drives).await
}

#[tauri::command]
async fn analyze_drive(letter: String) -> Result<u32, String> {
    blocking(move || disk::analyze(&letter)).await
}

#[tauri::command]
async fn optimize_drive(letter: String, media: String) -> Result<(), String> {
    blocking(move || disk::optimize(&letter, &media)).await
}

// ---- Inicialização ----

#[tauri::command]
async fn list_startup() -> Result<Vec<StartupItem>, String> {
    blocking(startup::list).await
}

#[tauri::command]
async fn set_startup_enabled(id: String, enabled: bool) -> Result<(), String> {
    blocking(move || startup::set_enabled(&id, enabled)).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(AppCache::default())
        .manage(LeftoverCache::default())
        .invoke_handler(tauri::generate_handler![
            system_info,
            list_apps, get_icons, create_restore_point, uninstall_app, scan_leftovers, remove_leftovers,
            list_history, restore_op, purge_op,
            scan_cleaner, run_cleaner,
            list_drives, analyze_drive, optimize_drive,
            list_startup, set_startup_enabled,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
