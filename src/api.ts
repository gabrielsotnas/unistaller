// Typed wrappers for the Rust commands in src-tauri/src/lib.rs.
// Types mirror src-tauri/src/types.rs (camelCase).
import { invoke } from "@tauri-apps/api/core";

export interface SystemInfo { isAdmin: boolean }
export interface App {
  id: string; name: string; publisher?: string | null; version?: string | null;
  installDate?: string | null; sizeBytes?: number | null; installLocation?: string | null;
  uninstallString?: string | null; quietUninstallString?: string | null; displayIcon?: string | null;
  kind: "win32" | "store"; registryKey?: string | null; packageFullName?: string | null;
}
export interface RestorePoint { status: "created" | "recent"; date?: string | null }
export interface UninstallResult { exitCode?: number | null; stillInstalled: boolean }
export interface Leftover {
  id: string; kind: "folder" | "file" | "key" | "value"; path: string; valueName?: string | null;
  sizeBytes: number; confidence: number; reasons: string[]; selected: boolean;
}
export interface OpSummary { id: string; appName: string; date: string; itemCount: number; totalBytes: number }
export interface CleanRule {
  id: string; name: string; description: string; category: "Sistema" | "Navegadores" | "Aplicativos";
  requiresAdmin: boolean; sizeBytes: number; files: number; note?: string | null;
}
export interface CleanResult { freedBytes: number; removedFiles: number; skippedFiles: number }
export interface Drive { letter: string; label: string; fs: string; size: number; free: number; media: "SSD" | "HDD" | "Unknown"; health: string }
export interface StartupItem { id: string; name: string; command: string; location: string; scope: "user" | "machine"; enabled: boolean; targetExists: boolean }

export const api = {
  systemInfo: () => invoke<SystemInfo>("system_info"),
  listApps: () => invoke<App[]>("list_apps"),
  getIcons: (ids: string[]) => invoke<Record<string, string>>("get_icons", { ids }),
  createRestorePoint: (appId: string) => invoke<RestorePoint>("create_restore_point", { id: appId }),
  uninstallApp: (id: string, silent: boolean) => invoke<UninstallResult>("uninstall_app", { id, silent }),
  scanLeftovers: (id: string) => invoke<Leftover[]>("scan_leftovers", { id }),
  removeLeftovers: (appId: string, items: Leftover[]) => invoke<OpSummary>("remove_leftovers", { id: appId, itemIds: items.map((l) => l.id) }),
  listHistory: () => invoke<OpSummary[]>("list_history"),
  restoreOp: (id: string) => invoke<void>("restore_op", { id }),
  purgeOp: (id: string) => invoke<void>("purge_op", { id }),
  scanCleaner: () => invoke<CleanRule[]>("scan_cleaner"),
  runCleaner: (ids: string[]) => invoke<CleanResult>("run_cleaner", { ids }),
  listDrives: () => invoke<Drive[]>("list_drives"),
  analyzeDrive: (letter: string) => invoke<number>("analyze_drive", { letter }),
  optimizeDrive: (letter: string, media: string) => invoke<void>("optimize_drive", { letter, media }),
  listStartup: () => invoke<StartupItem[]>("list_startup"),
  setStartupEnabled: (id: string, enabled: boolean) => invoke<void>("set_startup_enabled", { id, enabled }),
};
