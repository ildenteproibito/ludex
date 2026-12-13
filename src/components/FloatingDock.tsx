import { AnimatePresence, motion } from "framer-motion";
import { CalendarDays, Check, Gamepad2, Globe, Library, Plus, Search, Settings2, ScanSearch, Minus, Square, X, ShoppingBag } from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { emit } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import type { Game, View } from "../types";
import { assetUrl } from "../lib/assets";
import { useEffect, useMemo, useRef, useState } from "react";
import { languageOptions, useLanguage, type Language } from "../context/LanguageContext";

type Props = {
  games: Game[]; selectedId: number | null; view: View; search: string;
  onSelect: (id: number) => void; onView: (view: View) => void; onSearch: (value: string) => void;
  onScan: () => void; onAdd: () => void; onSettings: () => void;
};

function RecentGameButton({ game, active, onSelect }: { game: Game; active: boolean; onSelect: () => void }) {
  const [failed, setFailed] = useState(false);
  const image = game.coverPath || game.iconPath;
  return <motion.button key={game.id} whileHover={{ scale: 1.18, y: -3 }} whileTap={{ scale: .94 }} className={`recent-game ${active ? "selected ring-2 ring-white" : ""}`} onClick={onSelect} aria-label={game.title}>
    {image && !failed ? <img className="h-full w-full rounded-full object-cover object-center" src={assetUrl(image, game.updatedAt)} alt="" onError={() => { if (import.meta.env.DEV) console.error("Immagine Dock non disponibile."); setFailed(true); }}/>: <span>{game.title.slice(0, 1)}</span>}
  </motion.button>;
}

export default function FloatingDock({ games, selectedId, view, search, onSelect, onView, onSearch, onScan, onAdd, onSettings }: Props) {
  const { lang, setLang, t } = useLanguage();
  const [languageOpen, setLanguageOpen] = useState(false);
  const languageMenuRef = useRef<HTMLDivElement>(null);
  const recent = useMemo(() => {
    const ordered = [...games].sort((a, b) => (b.lastPlayed ?? "").localeCompare(a.lastPlayed ?? ""));
    const items = ordered.slice(0, 8);
    const professorLayton = ordered.find(game => game.title.toLowerCase().includes("professor layton"));
    if (professorLayton && !items.some(game => game.id === professorLayton.id)) items.splice(7, 1, professorLayton);
    return items;
  }, [games]);
  const win = getCurrentWindow();

  useEffect(() => {
    void emit("epic-language-menu", languageOpen);
    if (languageOpen) void invoke("epic_webview_hide");
  }, [languageOpen]);

  useEffect(() => {
    if (!languageOpen) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !languageMenuRef.current?.contains(event.target)) setLanguageOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLanguageOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutside);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [languageOpen]);

  function chooseLanguage(language: Language) {
    setLang(language);
    setLanguageOpen(false);
  }

  return <>
    <header className="dock-wrap" data-tauri-drag-region>
      <nav className="floating-dock" data-tour="dock" aria-label="Navigazione principale">
        <button className={`dock-brand ${view === "home" ? "active" : ""}`} onClick={() => onView("home")} aria-label={t("home")}><Gamepad2 size={19}/></button>
        <span className="dock-separator" />
        <div className="dock-recent">
          {recent.map(game => <RecentGameButton key={game.id} game={game} active={view === "game" && selectedId === game.id} onSelect={() => { onSelect(game.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}/ >)}
        </div>
        <span className="dock-separator" />
        <button className={`dock-action ${view === "library" ? "active" : ""}`} onClick={() => onView("library")} aria-label={t("library")} data-tour="library"><Library size={17}/></button>
        <button className={`dock-action ${view === "epic" ? "active" : ""}`} style={{ width: 32, height: 32 }} onClick={() => onView("epic")} aria-label={t("epicStore")}><ShoppingBag size={17}/></button>
        <button className={`dock-action ${view === "calendar" ? "active" : ""}`} style={{ width: 32, height: 32 }} onClick={() => onView("calendar")} aria-label={t("calendar")} data-gamepad-focusable="true"><CalendarDays size={17}/></button>
        <label className="dock-search" data-tour="search"><Search size={16}/><input aria-label={t("search")} value={search} onChange={event => onSearch(event.target.value)} placeholder={t("search")} /></label>
        <button className="dock-action" onClick={onScan} aria-label={t("scanPc")} data-tour="scan"><ScanSearch size={17}/></button>
        <button className="dock-action" onClick={onAdd} aria-label={t("addGame")} data-tour="add"><Plus size={18}/></button>
        <div className="relative" ref={languageMenuRef}>
          <button type="button" className={`inline-flex flex-row items-center justify-center gap-1.5 h-8 px-2.5 rounded-full whitespace-nowrap shrink-0 transition-colors duration-150 ${languageOpen ? "bg-white/15 text-white" : "bg-transparent text-white/70 hover:bg-white/10 hover:text-white"}`} onClick={() => setLanguageOpen(open => !open)} aria-label={t("language")} aria-expanded={languageOpen}>
            <Globe className="w-3.5 h-3.5 shrink-0"/><span className="text-[11px] font-medium tracking-wider leading-none">{lang.toUpperCase()}</span>
          </button>
          <AnimatePresence>
            {languageOpen && <motion.div className="absolute right-0 top-[calc(100%+12px)] z-[100] min-w-[160px] rounded-2xl border border-white/15 bg-black/90 p-1.5 shadow-2xl backdrop-blur-xl" initial={{ opacity: 0, y: -6, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: .98 }} transition={{ duration: .16 }} role="menu" aria-label={t("selectLanguage")}>
              {languageOptions.map(option => <button key={option.code} type="button" role="menuitemradio" aria-checked={lang === option.code} onClick={() => chooseLanguage(option.code)} className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12px] transition-colors ${lang === option.code ? "bg-white/10 text-white" : "text-white/65 hover:bg-white/[0.06] hover:text-white"}`}>
                <span className="w-6 text-[10px] font-semibold tracking-[.08em] text-white/45">{option.code.toUpperCase()}</span>
                <span className="flex-1">{option.name}</span>
                {lang === option.code && <Check size={14} className="text-white/85"/>}
              </button>)}
            </motion.div>}
          </AnimatePresence>
        </div>
        <button className={`dock-action ${view === "settings" ? "active" : ""}`} onClick={onSettings} aria-label={t("settings")} data-tour="settings"><Settings2 size={17}/></button>
      </nav>
    </header>
    <div className="window-controls" data-tauri-drag-region>
      <button onClick={() => void win.minimize()} aria-label={t("minimize")}><Minus size={14}/></button>
      <button onClick={() => void win.toggleMaximize()} aria-label={t("maximize")}><Square size={11}/></button>
      <button className="close" onClick={() => void win.close()} aria-label={t("close")}><X size={15}/></button>
    </div>
  </>;
}
