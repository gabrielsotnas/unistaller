// Textos que o backend Rust devolve em português (cleaner.rs, disk.rs).
// Em português passam como vieram; em inglês usam esta tabela.
// Valor novo ou desconhecido aparece como veio, em vez de sumir.
import type { Lang } from "./settings";

const HEALTH_EN: Record<string, string> = {
  "Saudável": "Healthy",
  "Atenção": "Warning",
  "Com falhas": "Failing",
  "Desconhecido": "Unknown",
};

const BROWSER_DESC = "Page, code and GPU cache. Passwords, history and cookies stay.";

/** Regras de limpeza por id: nome (só quando não é marca) e descrição. */
const RULES_EN: Record<string, { name?: string; description: string }> = {
  user_temp: { name: "User temporary files", description: "Files that programs and installers leave in your Temp folder (older than 1 day)." },
  windows_temp: { name: "Windows temporary files", description: "Windows' own Temp folder (older than 1 day)." },
  windows_update: { name: "Windows Update cache", description: "Updates already downloaded and installed. Windows downloads them again if needed." },
  delivery_optimization: { name: "Delivery Optimization", description: "Update pieces kept to share with other PCs." },
  error_reports: { name: "Error reports", description: "Crash reports already sent or queued by Windows." },
  crash_dumps: { name: "Memory dumps", description: "Memory copies written when a program or Windows crashed." },
  thumbnails: { name: "Thumbnails", description: "Explorer's thumbnail and icon cache. Rebuilt when folders are opened." },
  inet_cache: { name: "Windows internet cache", description: "Temporary internet files used by Windows and older apps." },
  windows_logs: { name: "Windows logs", description: "Setup and diagnostic log files (.log, .etl)." },
  gpu_shaders: { name: "Graphics card shader cache", description: "Compiled shaders from games and apps. Rebuilt when needed." },
  recycle_bin: { name: "Recycle Bin", description: "Files you have already sent to the Recycle Bin." },
  chrome: { description: BROWSER_DESC },
  edge: { description: BROWSER_DESC },
  brave: { description: BROWSER_DESC },
  opera: { description: BROWSER_DESC },
  firefox: { description: "Page cache. Passwords, history and cookies stay." },
  discord: { description: "Cached images and code. Your messages stay on the server." },
  steam: { description: "Store and community cache inside Steam. Games are not affected." },
};

const NOTES_EN: Record<string, string> = {
  "Feche o navegador para limpar tudo": "Close the browser to clean everything",
  "Feche o aplicativo para limpar tudo": "Close the app to clean everything",
  "Alguns arquivos ficam em uso pelo Explorador e são pulados": "Some files are in use by Explorer and are skipped",
};

const REASONS_EN: Record<string, string> = {
  "Pasta de instalação do programa": "The program's install folder",
  "Atalho com o nome do programa": "Shortcut with the program's name",
  "Registro de desinstalação que ficou para trás": "Uninstall entry left behind",
  "Abria o programa removido junto com o Windows": "Started the removed program with Windows",
};
const WHAT_EN: Record<string, string> = { "da pasta": "folder", "da chave": "key" };

/** Reasons from leftovers.rs, some with names or counts inside. */
const REASON_PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^O nome (da pasta|da chave) é igual ao do programa$/, (m) => `The ${WHAT_EN[m[1]]} name matches the program's`],
  [/^O nome (da pasta|da chave) contém o nome do programa$/, (m) => `The ${WHAT_EN[m[1]]} name contains the program's name`],
  [/^O nome (da pasta|da chave) parece com o do programa$/, (m) => `The ${WHAT_EN[m[1]]} name looks like the program's`],
  [/^Fica dentro (da pasta|da chave) do editor \((.*)\)$/, (m) => `Inside the publisher's ${WHAT_EN[m[1]]} (${m[2]})`],
  [/^Também combina com (.+) e mais (\d+)$/, (m) => `Also matches ${m[1]} and ${m[2]} more`],
  [/^Também combina com (.+)$/, (m) => `Also matches ${m[1]}`],
];

export function reasonText(lang: Lang, reason: string): string {
  if (lang !== "en") return reason;
  if (REASONS_EN[reason]) return REASONS_EN[reason];
  for (const [re, fn] of REASON_PATTERNS) {
    const m = reason.match(re);
    if (m) return fn(m);
  }
  return reason;
}

export function healthText(lang: Lang, health: string): string {
  return lang === "en" ? HEALTH_EN[health] ?? health : health;
}

export function ruleText(lang: Lang, r: { id: string; name: string; description: string }): { name: string; description: string } {
  const en = lang === "en" ? RULES_EN[r.id] : undefined;
  return { name: en?.name ?? r.name, description: en?.description ?? r.description };
}

export function noteText(lang: Lang, note: string): string {
  return lang === "en" ? NOTES_EN[note] ?? note : note;
}
