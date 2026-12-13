import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import { open } from "@tauri-apps/plugin-dialog";
import { FolderPlus, RefreshCw, Trash2, Palette, Power, Check, Settings2, Layers, Info, Sparkles, type LucideIcon } from "lucide-react";
import type { Settings } from "../types";
import { useLanguage } from "../context/LanguageContext";

type Props = {
  settings: Settings;
  busy: boolean;
  onSave: (values: Partial<Settings>) => Promise<void>;
  onScan: () => void;
  onAddFolder: (path: string) => Promise<void>;
  onRemoveFolder: (path: string) => Promise<void>;
  onStartTour: () => void;
};

const themes = [
  { id: "pure-black", name: "pureBlack", background: "#000000", surface: "#0A0A0A", accent: "#FFFFFF" },
  { id: "lime", name: "lime", background: "#101D0A", surface: "#16250F", accent: "#C7F94F" },
  { id: "crimson-obsidian", name: "crimsonObsidian", background: "#0D0507", surface: "#160A0D", accent: "#E11D48" },
  { id: "emerald-abyss", name: "emeraldAbyss", background: "#040D0A", surface: "#091712", accent: "#10B981" },
  { id: "amethyst-dusk", name: "amethystDusk", background: "#090612", surface: "#120D21", accent: "#A855F7" },
  { id: "arctic-light", name: "arcticLight", background: "#F4F5F7", surface: "#FFFFFF", accent: "#000000" },
] as const;

const accents = [
  { id: "theme", color: "linear-gradient(135deg,#C7F94F,#A855F7)" },
  { id: "lime", color: "#C7F94F" },
  { id: "white", color: "#F4F4F5" },
  { id: "crimson", color: "#E11D48" },
  { id: "emerald", color: "#10B981" },
  { id: "violet", color: "#A855F7" },
] as const;

const coverSizes = [
  { id: "small", label: "coverSmall" },
  { id: "medium", label: "coverMedium" },
  { id: "large", label: "coverLarge" },
] as const;

type SectionId = "appearance" | "library" | "folders" | "startup" | "about";

function ToggleSwitch({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-label={label} aria-checked={checked} className={`toggle-switch ${checked ? "is-on" : ""}`} onClick={event => { event.stopPropagation(); onChange(!checked); }}><span className="toggle-knob"/></button>;
}

export default function SettingsView({ settings, busy, onSave, onScan, onAddFolder, onRemoveFolder, onStartTour }: Props) {
  const { t } = useLanguage();
  const [section, setSection] = useState<SectionId>("appearance");
  const [appVersion, setAppVersion] = useState("0.2.0");
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<Array<{ store: string; found: number; installed: number }>>([]);

  async function importStores() {
    setImporting(true);
    try {
      const rows = await invoke<Array<{ store: string; found: number; installed: number }>>("import_store_libraries");
      setImportResult(rows);
    } catch {
      setImportResult([]);
    } finally {
      setImporting(false);
    }
  }
  const [update, setUpdate] = useState<{ status: "idle" | "checking" | "latest" | "available" | "error"; version?: string }>({ status: "idle" });

  useEffect(() => {
    void getVersion().then(setAppVersion).catch(() => undefined);
  }, []);

  async function checkForUpdates() {
    setUpdate({ status: "checking" });
    try {
      const manifest = await invoke<{ version?: string } | null>("check_update");
      if (manifest && manifest.version) setUpdate({ status: "available", version: manifest.version });
      else setUpdate({ status: "latest" });
    } catch {
      setUpdate({ status: "error" });
    }
  }

  const updateLabel =
    update.status === "checking" ? t("checkingUpdate") :
    update.status === "latest" ? t("upToDate") :
    update.status === "available" ? `${t("updateAvailable")} v${update.version}` :
    update.status === "error" ? t("updateFailed") : "";
  const selectedTheme = themes.some(theme => theme.id === settings.theme) ? settings.theme : "pure-black";
  const folders = useMemo<string[]>(() => { try { return JSON.parse(settings.scan_folders || "[]"); } catch { return []; } }, [settings.scan_folders]);

  useEffect(() => { document.documentElement.dataset.theme = selectedTheme; }, [selectedTheme]);

  const sections: Array<{ id: SectionId; icon: LucideIcon; label: string }> = [
    { id: "appearance", icon: Palette, label: t("appearance") },
    { id: "library", icon: Layers, label: t("library") },
    { id: "folders", icon: Settings2, label: t("scanFolders") },
    { id: "startup", icon: Power, label: t("startupBehavior") },
    { id: "about", icon: Info, label: t("about") },
  ];

  async function pickFolder() {
    const selected = await open({ directory: true, multiple: false, title: t("selectFolder") });
    if (typeof selected === "string") await onAddFolder(selected);
  }

  const appearance = <section className="settings-panel">
    <div className="settings-panel-title"><Palette/><div><h2>{t("appearance")}</h2><p>{t("interfaceTheme")}</p></div></div>
    <div className="theme-options grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">{themes.map(theme => <button key={theme.id} type="button" aria-pressed={selectedTheme === theme.id} className={`theme-option ${selectedTheme === theme.id ? "selected" : ""}`} onClick={() => void onSave({ theme: theme.id })}><span className="theme-preview" style={{ background: theme.background }}><span style={{ background: theme.surface }}><i style={{ background: theme.accent }}/></span></span><span className="theme-option-name">{t(theme.name)}</span>{selectedTheme === theme.id && <Check className="theme-selected-icon" size={15}/>}</button>)}</div>
    <div className="settings-row"><span><strong>{t("accentColor")}</strong><small>{t("interfaceTheme")}</small></span><div className="accent-row">{accents.map(accent => <button key={accent.id} type="button" aria-label={`${t("accentColor")} ${accent.id}`} aria-pressed={settings.accent === accent.id} className={`accent-dot ${settings.accent === accent.id ? "selected" : ""}`} style={{ background: accent.color }} onClick={() => void onSave({ accent: accent.id as Settings["accent"] })}/>)}</div></div>
    <div className="settings-row"><span><strong>{t("density")}</strong><small>{t("appearance")}</small></span><div className="segmented"><button type="button" className={settings.density === "comfortable" ? "active" : ""} onClick={() => void onSave({ density: "comfortable" })}>{t("comfortable")}</button><button type="button" className={settings.density === "compact" ? "active" : ""} onClick={() => void onSave({ density: "compact" })}>{t("compact")}</button></div></div>
    <div className="settings-row"><span><strong>{t("backgroundLabel")}</strong><small>{t("appearance")}</small></span><div className="segmented"><button type="button" className={settings.background === "solid" ? "active" : ""} onClick={() => void onSave({ background: "solid" })}>{t("solid")}</button><button type="button" className={settings.background === "gradient" ? "active" : ""} onClick={() => void onSave({ background: "gradient" })}>{t("gradient")}</button></div></div>
  </section>;

  const library = <section className="settings-panel">
    <div className="settings-panel-title"><Layers/><div><h2>{t("libraryDefaults")}</h2><p>{t("yourLibrary")}</p></div></div>
    <div className="settings-row"><span><strong>{t("defaultSorting")}</strong><small>{t("sortBy")}</small></span><select value={settings.library_sort} onChange={event => void onSave({ library_sort: event.target.value as Settings["library_sort"] })}><option value="az">{t("sortAZ")}</option><option value="recent">{t("sortRecentlyPlayed")}</option><option value="playtime">{t("sortPlaytime")}</option><option value="status">{t("sortStatus")}</option></select></div>
    <div className="settings-row"><span><strong>{t("defaultFilter")}</strong><small>{t("platform")}</small></span><select value={settings.library_filter} onChange={event => void onSave({ library_filter: event.target.value })}><option value="all">{t("all")}</option><option value="Steam">Steam</option><option value="Epic">Epic</option><option value="GOG">GOG</option><option value="Xbox">Xbox</option><option value="Custom">{t("custom")}</option></select></div>
    <div className="settings-row"><span><strong>{t("coverSize")}</strong><small>{t("yourLibrary")}</small></span><div className="segmented">{coverSizes.map(size => <button key={size.id} type="button" className={settings.cover_size === size.id ? "active" : ""} onClick={() => void onSave({ cover_size: size.id })}>{t(size.label)}</button>)}</div></div>
    <div className="settings-row"><span><strong>{t("importStores")}</strong><small>{t("importStoresDescription")}</small></span><button type="button" className="secondary-button" onClick={() => void importStores()} disabled={importing}>{importing ? t("importing") : t("importNow")}</button></div>
    {importResult.length > 0 && <div className="settings-folder-list">{importResult.map(row => <div className="settings-folder" key={row.store}><span>{row.store}</span><span>{row.found} {t("importFound")} · {row.installed} {t("importInLibrary")}</span></div>)}</div>}
    <div className="settings-row" onClick={() => void onSave({ show_unplayed: String(settings.show_unplayed === "false") })}><span><strong>{t("showUnplayed")}</strong><small>{t("notLaunchedYet")}</small></span><ToggleSwitch label={t("showUnplayed")} checked={settings.show_unplayed !== "false"} onChange={value => void onSave({ show_unplayed: String(value) })}/></div>
  </section>;

  const foldersPanel = <section className="settings-panel">
    <div className="settings-panel-title"><FolderPlus/><div><h2>{t("scanFolders")}</h2><p>{t("scanFoldersDescription")}</p></div></div>
    <div className="settings-folder-list">{folders.map(folder => <div className="settings-folder" key={folder}><span>{folder}</span><button type="button" onClick={() => void onRemoveFolder(folder)} aria-label={`${t("remove")} ${folder}`}><Trash2 size={15}/></button></div>)}{!folders.length && <p className="settings-empty">{t("noCustomFolders")}</p>}</div>
    <div className="settings-actions"><button type="button" className="secondary-button" onClick={() => void pickFolder()}><FolderPlus size={15}/> {t("addFolder")}</button><button type="button" className="play-button" onClick={onScan} disabled={busy}><RefreshCw size={15}/> {t("scanNow")}</button></div>
  </section>;

  const startup = <section className="settings-panel">
    <div className="settings-panel-title"><Power/><div><h2>{t("startupBehavior")}</h2><p>{t("startupDescription")}</p></div></div>
    <div className="settings-row" onClick={() => void onSave({ confirm_launch: String(settings.confirm_launch !== "true") })}><span><strong>{t("confirmLaunch")}</strong><small>{t("confirmLaunchDescription")}</small></span><ToggleSwitch label={t("confirmLaunch")} checked={settings.confirm_launch === "true"} onChange={value => void onSave({ confirm_launch: String(value) })}/></div>
    <div className="settings-row" onClick={() => void onSave({ minimize_on_launch: String(settings.minimize_on_launch !== "true") })}><span><strong>{t("minimizeOnLaunch")}</strong><small>{t("minimizeDescription")}</small></span><ToggleSwitch label={t("minimizeOnLaunch")} checked={settings.minimize_on_launch === "true"} onChange={value => void onSave({ minimize_on_launch: String(value) })}/></div>
    <div className="settings-row" onClick={() => void onSave({ close_to_tray: String(settings.close_to_tray !== "true") })}><span><strong>{t("closeToTray")}</strong><small>{t("closeToTrayDescription")}</small></span><ToggleSwitch label={t("closeToTray")} checked={settings.close_to_tray === "true"} onChange={value => void onSave({ close_to_tray: String(value) })}/></div>
  </section>;

  const about = <section className="settings-panel">
    <div className="settings-panel-title"><Info/><div><h2>{t("about")}</h2><p>Ludex</p></div></div>
    <div className="settings-row about-row"><span><strong>{t("version")}</strong><small>Ludex {appVersion}{updateLabel ? ` · ${updateLabel}` : ""}</small></span><span className="about-links"><button type="button" className="secondary-button" onClick={onStartTour}><Sparkles size={14}/> {t("replayTutorial")}</button><button type="button" className="secondary-button" onClick={() => void invoke("open_external_url", { url: "https://github.com/ildenteproibito/ludex" })}>GitHub</button><button type="button" className="secondary-button" onClick={() => void checkForUpdates()} disabled={update.status === "checking"}>{update.status === "checking" ? t("checkingUpdate") : t("checkUpdates")}</button>{update.status === "available" && <button type="button" className="secondary-button" onClick={() => void invoke("run_update_setup")}>{t("installUpdate")}</button>}</span></div>
  </section>;

  return <div className="settings-view">
    <header className="settings-header"><h1>{t("settings")}</h1><p>{t("settingsSubtitle")}</p></header>
    <div className="settings-shell">
      <nav className="settings-nav" aria-label={t("settings")}>
        {sections.map(item => <button key={item.id} type="button" className={section === item.id ? "active" : ""} onClick={() => setSection(item.id)}><item.icon size={16}/><span>{item.label}</span></button>)}
      </nav>
      <div className="settings-content">
        {section === "appearance" && appearance}
        {section === "library" && library}
        {section === "folders" && foldersPanel}
        {section === "startup" && startup}
        {section === "about" && about}
      </div>
    </div>
  </div>;
}
