import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { AnimatePresence, motion } from "framer-motion";
import { Check, FolderOpen, FolderPlus, LoaderCircle, X } from "lucide-react";
import FloatingDock from "./components/FloatingDock";
import OnboardingTour, { TOUR_STORAGE_KEY } from "./components/OnboardingTour";
import HomeView from "./components/HomeView";
import type { Game, Settings, View } from "./types";
import { LanguageProvider, useLanguage } from "./context/LanguageContext";
import useGamepadNavigation from "./hooks/useGamepadNavigation";
import type { GameCollection } from "./types";

const HeroView = lazy(() => import("./components/HeroView"));
const DetailsSection = lazy(() => import("./components/DetailsSection"));
const LibraryGrid = lazy(() => import("./components/LibraryGrid"));
const SettingsView = lazy(() => import("./components/SettingsView"));
const EpicStoreView = lazy(() => import("./components/EpicStoreView"));
const GameEditModal = lazy(() => import("./components/GameEditModal"));
const CalendarWishlistView = lazy(() => import("./components/CalendarWishlistView"));

const defaultSettings: Settings = { theme: "pure-black", minimize_on_launch: "true", close_to_tray: "false", scan_folders: "[]", accent: "theme", density: "comfortable", background: "solid", library_sort: "az", library_filter: "all", cover_size: "medium", show_unplayed: "true", confirm_launch: "false" };
const supportedAccents = ["theme", "lime", "crimson", "emerald", "violet", "white"] as const;
const supportedDensities = ["comfortable", "compact"] as const;
const supportedBackgrounds = ["solid", "gradient"] as const;
const supportedCovers = ["small", "medium", "large"] as const;
const supportedSorts = ["az", "recent", "playtime", "status"] as const;

function applyAppearance(settings: Settings) {
  const root = document.documentElement;
  root.dataset.theme = settings.theme;
  root.dataset.accent = supportedAccents.includes(settings.accent) ? settings.accent : "theme";
  root.dataset.density = supportedDensities.includes(settings.density) ? settings.density : "comfortable";
  root.dataset.background = supportedBackgrounds.includes(settings.background) ? settings.background : "solid";
  root.dataset.cover = supportedCovers.includes(settings.cover_size) ? settings.cover_size : "medium";
  root.dataset.unplayed = settings.show_unplayed === "false" ? "off" : "on";
}
const supportedThemes = ["pure-black", "lime", "crimson-obsidian", "emerald-abyss", "amethyst-dusk", "arctic-light"] as const;
function normalizeTheme(value: string | undefined) {
  return supportedThemes.includes(value as typeof supportedThemes[number]) ? value as typeof supportedThemes[number] : "pure-black";
}

function GlobalWebviewSecurityGuards() {
  useEffect(() => {
    const blockContextMenu = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    };
    const blockZoomWheel = (event: WheelEvent) => {
      if (event.ctrlKey) event.preventDefault();
    };
    const blockExternalDrop = (event: DragEvent) => {
      event.preventDefault();
      event.stopPropagation();
    };
    const blockBrowserShortcuts = (event: KeyboardEvent) => {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const ctrl = event.ctrlKey || event.metaKey;
      const alt = event.altKey;
      const shift = event.shiftKey;
      const target = event.target;
      const isEditable = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable);
      if (isEditable) {
        const standardEdit = !alt && !shift && ctrl && ["c", "v", "x", "a", "z"].includes(key);
        const fieldNavigation = !alt && ["Backspace", "Tab", "Enter", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key) && (!ctrl || key === "Backspace");
        if (standardEdit || fieldNavigation) return;
      }
      const functionKey = ["F1", "F3", "F5", "F6", "F7", "F11", "F12"].includes(key);
      const altNavigation = alt && ["ArrowLeft", "ArrowRight", "Home", "F4"].includes(key);
      const browserCombo = ctrl && ["s", "p", "o", "w", "n", "t", "l", "h", "j", "d", "e", "k", "r", "u", "+", "=", "-", "0"].includes(key);
      const devtoolsCombo = ctrl && shift && ["i", "j", "c", "k", "n", "t", "r"].includes(key);
      if (functionKey || altNavigation || browserCombo || devtoolsCombo) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
      }
    };

    window.addEventListener("contextmenu", blockContextMenu, true);
    window.addEventListener("wheel", blockZoomWheel, { passive: false, capture: true });
    window.addEventListener("keydown", blockBrowserShortcuts, true);
    window.addEventListener("dragover", blockExternalDrop, true);
    window.addEventListener("drop", blockExternalDrop, true);
    return () => {
      window.removeEventListener("contextmenu", blockContextMenu, true);
      window.removeEventListener("wheel", blockZoomWheel, true);
      window.removeEventListener("keydown", blockBrowserShortcuts, true);
      window.removeEventListener("dragover", blockExternalDrop, true);
      window.removeEventListener("drop", blockExternalDrop, true);
    };
  }, []);
  return null;
}

function AppContent() {
  const { t, lang } = useLanguage();
  const [games, setGames] = useState<Game[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [view, setView] = useState<View>("home");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const noticeTimer = useRef<number | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [collections, setCollections] = useState<GameCollection[]>([]);
  const [collectionFilter, setCollectionFilter] = useState<number | null>(null);
  const [sortMode, setSortMode] = useState("az");
  const [tourOpen, setTourOpen] = useState(() => {
    try { return !localStorage.getItem(TOUR_STORAGE_KEY); } catch { return false; }
  });
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [pendingLaunch, setPendingLaunch] = useState<Game | null>(null);
  const [updatePrompt, setUpdatePrompt] = useState<{ version: string } | null>(null);
  const [updateStarting, setUpdateStarting] = useState(false);
  const [updateError, setUpdateError] = useState("");
  const prefsApplied = useRef(false);
  const [form, setForm] = useState({ title: "", platform: "Manual", executable: "", coverPath: "", heroPath: "" });
  const selected = useMemo(() => games.find(game => game.id === selectedId) ?? null, [games, selectedId]);
  const visibleGames = useMemo(() => {
    const filtered = games.filter(game => {
    const matchesPlatform = filter === "all" || (filter === "Custom" ? ["Manual", "Custom"].includes(game.platform) : game.platform.toLowerCase().includes(filter.toLowerCase()));
    const matchesCollection = collectionFilter === null || (game.collectionIds ?? []).includes(collectionFilter);
    return matchesPlatform && matchesCollection && `${game.title} ${game.platform}`.toLowerCase().includes(search.toLowerCase());
    });
    return filtered.sort((a, b) => {
      if (sortMode === "recent") return (b.lastPlayed ?? "").localeCompare(a.lastPlayed ?? "");
      if (sortMode === "playtime") return b.playtimeMinutes - a.playtimeMinutes;
      if (sortMode === "status") return a.completionStatus.localeCompare(b.completionStatus) || a.title.localeCompare(b.title);
      return a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
    });
  }, [games, filter, search, collectionFilter, sortMode]);

  const handleBack = useCallback(() => {
    if (editOpen) { setEditOpen(false); return; }
    if (addOpen) { setAddOpen(false); return; }
    if (view === "game") { setView("library"); return; }
    if (view !== "home") setView("home");
  }, [editOpen, addOpen, view]);
  const handleGamepadSection = useCallback((direction: number) => {
    const sections: View[] = ["home", "library", "epic", "calendar", "settings"];
    const current = view === "game" ? 1 : sections.indexOf(view);
    const target = sections[(current + direction + sections.length) % sections.length];
    if (target !== "epic") void invoke("epic_webview_hide");
    setView(target);
  }, [view]);
  useGamepadNavigation(handleBack, handleGamepadSection);

  useEffect(() => {
    const scrollContainer = document.querySelector<HTMLElement>(".main-scroll");
    if (!scrollContainer) return;
    scrollContainer.scrollTop = 0;

    if (!document.documentElement.classList.contains("gamepad-active")) return;
    const frame = requestAnimationFrame(() => {
      const firstFocusable = scrollContainer.querySelector<HTMLElement>(
        '[data-gamepad-focusable="true"]:not(:disabled):not([aria-hidden="true"])'
      );
      firstFocusable?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [view]);

  function notify(message: string) {
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    setNotice(message);
    noticeTimer.current = window.setTimeout(() => {
      setNotice(current => current === message ? "" : current);
      noticeTimer.current = null;
    }, 4000);
  }

  useEffect(() => () => {
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
  }, []);

  async function refresh(isCancelled: () => boolean = () => false) {
    try {
      const [rows, stored, collectionRows] = await Promise.all([invoke<Game[]>("get_games"), invoke<Record<string, string>>("get_settings"), invoke<GameCollection[]>("get_collections")]);
      if (isCancelled()) return;
      setGames(rows);
      setCollections(collectionRows);
      setSelectedId(current => rows.some(game => game.id === current) ? current : rows[0]?.id ?? null);
      const theme = normalizeTheme(stored.theme);
      const merged = { ...defaultSettings, ...stored, theme } as Settings;
      setSettings(merged);
      applyAppearance(merged);
      if (!prefsApplied.current) {
        prefsApplied.current = true;
        setFilter(typeof stored.library_filter === "string" && stored.library_filter ? stored.library_filter : "all");
        setSortMode(supportedSorts.includes(stored.library_sort as typeof supportedSorts[number]) ? stored.library_sort as typeof supportedSorts[number] : "az");
      }
      try { localStorage.setItem("launcher_theme", theme); } catch { /* Storage can be unavailable in restricted webviews. */ }
      void emit("sync-ui-prefs", { theme, lang });
    } catch (error) { if (!isCancelled()) notify(`${t("databaseError")}: ${String(error)}`); }
  }

  useEffect(() => {
    let cancelled = false;
    void refresh(() => cancelled);
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    let cancelled = false;
    void invoke<{ version?: string } | null>("check_update")
      .then(manifest => {
        const version = manifest?.version?.trim().replace(/^v/i, "");
        if (!cancelled && version) setUpdatePrompt({ version });
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    const blockDrag = (event: DragEvent) => event.preventDefault();
    const isWritableField = (target: EventTarget | null) =>
      target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
    const blockSelectionOrCopy = (event: Event) => {
      if (!isWritableField(event.target)) event.preventDefault();
    };

    window.addEventListener("dragstart", blockDrag, true);
    document.addEventListener("selectstart", blockSelectionOrCopy, true);
    document.addEventListener("copy", blockSelectionOrCopy, true);
    return () => {
      window.removeEventListener("dragstart", blockDrag, true);
      document.removeEventListener("selectstart", blockSelectionOrCopy, true);
      document.removeEventListener("copy", blockSelectionOrCopy, true);
    };
  }, []);
  useEffect(() => {
    const blockContextMenu = (event: MouseEvent) => event.preventDefault();
    window.addEventListener("contextmenu", blockContextMenu);
    return () => window.removeEventListener("contextmenu", blockContextMenu);
  }, []);
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    void listen<{ gameId: number; minutes: number }>("game-playtime-updated", event => {
      const { gameId, minutes } = event.payload;
      setGames(rows => rows.map(game => game.id === gameId ? { ...game, playtimeMinutes: game.playtimeMinutes + minutes } : game));
    }).then(stop => { if (disposed) stop(); else unlisten = stop; });
    return () => { disposed = true; unlisten?.(); };
  }, []);
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    void listen<string>("tray-navigate", event => {
      const next = event.payload;
      if (next === "home" || next === "library" || next === "settings") setView(next);
    }).then(stop => { if (disposed) stop(); else unlisten = stop; });
    return () => { disposed = true; unlisten?.(); };
  }, []);

  useEffect(() => {
    if (view === "epic" && (addOpen || editOpen)) void invoke("epic_webview_hide");
  }, [view, addOpen, editOpen]);

  async function installPromptUpdate() {
    setUpdateStarting(true);
    setUpdateError("");
    try {
      await invoke("run_update_setup");
      setUpdatePrompt(null);
    } catch (error) {
      setUpdateError(`${t("updateFailed")}: ${String(error)}`);
    } finally {
      setUpdateStarting(false);
    }
  }

  async function launch(id: number, force = false) {
    const target = games.find(game => game.id === id) ?? null;
    if (!force && settings.confirm_launch === "true" && target) { setPendingLaunch(target); return; }
    try { await invoke("launch_game", { id }); await refresh(); notify(t("gameLaunched")); }
    catch (error) { notify(String(error)); }
  }

  async function favorite(id: number) {
    try { const value = await invoke<boolean>("toggle_favorite", { id }); setGames(rows => rows.map(game => game.id === id ? { ...game, favorite: value } : game)); }
    catch (error) { notify(String(error)); }
  }

  async function scan() {
    setBusy(true);
    try { const rows = await invoke<Game[]>("scan_pc"); setGames(rows); await emit("wishlist-installed-refresh"); if (!selectedId && rows[0]) setSelectedId(rows[0].id); notify(t("scanCompleted")); }
    catch (error) { notify(`${t("scanFailed")}: ${String(error)}`); }
    finally { setBusy(false); }
  }

  async function syncArtwork() {
    setBusy(true);
    try { setGames(await invoke<Game[]>("sync_steamgriddb_artwork")); notify(t("mediaUpdated")); }
    catch (error) { notify(`${t("syncFailed")}: ${String(error)}`); }
    finally { setBusy(false); }
  }

  async function browseExecutable() {
    try {
      const path = await invoke<string | null>("pick_executable_file");
      if (!path) return;
      const suggestedTitle = path.split(/[\\/]/).pop()?.replace(/\.(exe|lnk|bat)$/i, "") ?? "";
      setForm(current => ({ ...current, executable: path, title: current.title.trim() ? current.title : suggestedTitle }));
    } catch (error) { notify(String(error)); }
  }

  async function createCollection(name: string) {
    try {
      await invoke("create_collection", { name });
      setCollections(await invoke<GameCollection[]>("get_collections"));
      notify(t("collectionCreated"));
    } catch (error) { notify(String(error)); }
  }

  async function deleteCollection(id: number) {
    try {
      await invoke("delete_collection", { id });
      setCollections(await invoke<GameCollection[]>("get_collections"));
      setCollectionFilter(current => current === id ? null : current);
      await refresh();
    } catch (error) { notify(String(error)); }
  }

  async function setHero(path: string) {
    if (!selected) return;
    try { await invoke("update_hero_image", { id: selected.id, heroPath: path }); setGames(rows => rows.map(game => game.id === selected.id ? { ...game, heroPath: path, updatedAt: new Date().toISOString() } : game)); }
    catch (error) { notify(String(error)); }
  }

  async function saveSettings(values: Partial<Settings>) {
    const safeValues = values.theme ? { ...values, theme: normalizeTheme(values.theme) } : values;
    const next = { ...settings, ...safeValues };
    setSettings(next);
    applyAppearance(next);
    try {
      const stored = await invoke<Record<string, string>>("save_settings", { values: safeValues });
      const theme = normalizeTheme(stored.theme);
      const merged = { ...defaultSettings, ...stored, theme } as Settings;
      setSettings(merged);
      applyAppearance(merged);
      if (safeValues.theme) {
        document.documentElement.dataset.theme = theme;
        try { localStorage.setItem("launcher_theme", theme); } catch { /* Storage can be unavailable in restricted webviews. */ }
        await emit("sync-ui-prefs", { theme, lang });
      }
    }
    catch (error) { notify(`${t("saveFailed")}: ${String(error)}`); }
  }

  async function addFolder(path: string) {
    try { const folders = await invoke<string[]>("add_scan_folder", { path }); setSettings(current => ({ ...current, scan_folders: JSON.stringify(folders) })); }
    catch (error) { notify(String(error)); }
  }

  async function removeFolder(path: string) {
    try { const folders = await invoke<string[]>("remove_scan_folder", { path }); setSettings(current => ({ ...current, scan_folders: JSON.stringify(folders) })); }
    catch (error) { notify(String(error)); }
  }

  async function addGame(event: React.FormEvent) {
    event.preventDefault(); setBusy(true);
    try {
      const rows = await invoke<Game[]>("add_game", { title: form.title, platform: form.platform, executable: form.executable, coverPath: form.coverPath || null, heroPath: form.heroPath || null });
      setGames(rows); const added = rows.find(game => game.executable.toLowerCase() === form.executable.toLowerCase());
      if (added) { setSelectedId(added.id); setView("game"); }
      setAddOpen(false); setForm({ title: "", platform: "Manual", executable: "", coverPath: "", heroPath: "" }); notify(t("gameAdded"));
    } catch (error) { notify(String(error)); }
    finally { setBusy(false); }
  }

  function changeView(next: View) {
    const target = view === next && next !== "home" ? "home" : next;
    if (target !== "epic") void invoke("epic_webview_hide");
    setView(target);
  }

  return <main className="app-shell">
    <FloatingDock games={games} selectedId={selected?.id ?? null} view={view} search={search} onSelect={id => { setSelectedId(id); setView("game"); requestAnimationFrame(() => document.querySelector(".main-scroll")?.scrollTo({ top: 0, behavior: "smooth" })); }} onView={changeView} onSearch={setSearch} onScan={() => void scan()} onAdd={() => { if (view === "epic") void invoke("epic_webview_hide"); setAddOpen(true); }} onSettings={() => { if (view === "epic") void invoke("epic_webview_hide"); setView("settings"); }} />
    <div className="main-scroll">
      <Suspense fallback={null}>
        {view === "home" && <HomeView games={games} onSelect={id => { setSelectedId(id); setView("game"); }} onPlay={launch}/>}
        {view === "game" && <div key={selected?.id ?? "no-game"}><HeroView key={selected?.id ?? -1} game={selected} onPlay={launch} onFavorite={favorite} onEdit={() => setEditOpen(true)} onDetails={() => document.getElementById("details")?.scrollIntoView({ behavior: "smooth" })}/><div className="content-wrap"><DetailsSection key={selected?.id ?? -1} game={selected} onHero={setHero} onGameUpdated={(id, updates) => setGames(rows => rows.map(game => game.id === id ? { ...game, ...updates } : game))}/></div></div>}
        {view === "library" && <div className="library-view content-wrap"><LibraryGrid games={visibleGames} selectedId={selected?.id ?? null} filter={filter} syncing={busy} collections={collections} collectionFilter={collectionFilter} sortMode={sortMode} onFilter={setFilter} onCollectionFilter={setCollectionFilter} onCreateCollection={createCollection} onDeleteCollection={deleteCollection} onSort={setSortMode} onRandom={() => { if (!visibleGames.length) return; const game = visibleGames[Math.floor(Math.random() * visibleGames.length)]; setSelectedId(game.id); setView("game"); }} onSelect={id => { setSelectedId(id); setView("game"); }} onPlay={launch} onFavorite={favorite} onSync={() => void syncArtwork()}/></div>}
        {view === "settings" && <SettingsView settings={settings} busy={busy} onSave={saveSettings} onScan={() => void scan()} onAddFolder={addFolder} onRemoveFolder={removeFolder} onStartTour={() => setTourOpen(true)}/>}
        {view === "epic" && <EpicStoreView/>}
        {view === "calendar" && <CalendarWishlistView onOpenInstalled={appId => { const installed = games.find(game => game.sourceId === `steam:${appId}` || game.executable.includes(`steam://rungameid/${appId}`)); if (installed) { setSelectedId(installed.id); setView("game"); } }}/ >}
      </Suspense>
    </div>
    <AnimatePresence>{notice && <motion.div className="toast" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}><span className="toast-mark"><Check size={14}/></span>{notice}<button onClick={() => setNotice("")} aria-label={t("close")}><X size={14}/></button></motion.div>}</AnimatePresence>
    {busy && <div className="busy-indicator"><LoaderCircle size={15}/> {t("operationInProgress")}</div>}
    <AnimatePresence>{addOpen && <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={event => { if (event.target === event.currentTarget) setAddOpen(false); }}><motion.form className="add-modal glass-panel" onSubmit={addGame} initial={{ opacity: 0, y: 18, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .98 }}>
      <div className="modal-title"><h2>{t("addGameTitle")}</h2><button type="button" className="modal-close" onClick={() => setAddOpen(false)} aria-label={t("close")}><X size={18}/></button></div>
      <label>{t("title")}<input required value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} placeholder={t("nameOfGame")}/></label>
      <div className="form-two"><label>{t("platform")}<select value={form.platform} onChange={event => setForm({ ...form, platform: event.target.value })}><option value="Manual">{t("manual")}</option><option value="Steam">Steam</option><option value="Epic Games">Epic Games</option><option value="GOG">GOG</option><option value="Xbox">Xbox</option><option value="Riot">Riot</option></select></label><label>{t("executableFile")}<div className="browse-field"><input required value={form.executable} onChange={event => setForm({ ...form, executable: event.target.value })} placeholder="D:\\Games\\game.exe"/><button type="button" className="secondary-button" onClick={() => void browseExecutable()}><FolderOpen size={14}/>{t("browse")}</button></div></label></div>
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setAddOpen(false)}>{t("cancel")}</button><button className="play-button" type="submit" disabled={busy}><FolderPlus size={15}/> {t("addGame")}</button></div>
    </motion.form></motion.div>}</AnimatePresence>
    {editOpen && <Suspense fallback={null}><GameEditModal game={selected} onClose={() => setEditOpen(false)} onUpdated={updated => setGames(rows => rows.map(game => game.id === updated.id ? updated : updated.isPinnedHero ? { ...game, isPinnedHero: false } : game))} onRemoved={id => { setGames(rows => rows.filter(game => game.id !== id)); setSelectedId(current => current === id ? null : current); setView("library"); }} onNotice={notify}/></Suspense>}
    {pendingLaunch && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setPendingLaunch(null); }}><div className="add-modal glass-panel launch-confirm"><div className="modal-title"><h2>{pendingLaunch.title}</h2><button type="button" className="modal-close" onClick={() => setPendingLaunch(null)} aria-label={t("close")}><X size={18}/></button></div><p>{t("confirmLaunchDescription")}</p><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setPendingLaunch(null)}>{t("cancel")}</button><button type="button" className="play-button" onClick={() => { const id = pendingLaunch.id; setPendingLaunch(null); void launch(id, true); }}>{t("playNow")}</button></div></div></div>}
    {updatePrompt && !tourOpen && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !updateStarting) setUpdatePrompt(null); }}><div className="add-modal glass-panel launch-confirm update-prompt" role="dialog" aria-modal="true" aria-labelledby="update-prompt-title"><div className="modal-title"><h2 id="update-prompt-title">{t("updatePopupTitle")}</h2><button type="button" className="modal-close" onClick={() => setUpdatePrompt(null)} disabled={updateStarting} aria-label={t("close")}><X size={18}/></button></div><p>{t("updatePopupDescription").replace("{version}", updatePrompt.version)}</p>{updateError && <p className="update-error">{updateError}</p>}<div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setUpdatePrompt(null)} disabled={updateStarting}>{t("updateLater")}</button><button type="button" className="play-button" onClick={() => void installPromptUpdate()} disabled={updateStarting}>{t("updateNow")}</button></div></div></div>}
    {tourOpen && <OnboardingTour onClose={() => setTourOpen(false)}/>}
  </main>;
}

export default function App() {
  return <LanguageProvider><GlobalWebviewSecurityGuards/><AppContent /></LanguageProvider>;
}
