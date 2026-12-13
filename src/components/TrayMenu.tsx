import { useCallback, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { AppWindow, Library, Power, Settings } from "lucide-react";
import { useLanguage, type Language } from "../context/LanguageContext";

const supportedThemes = ["pure-black", "lime", "crimson-obsidian", "emerald-abyss", "amethyst-dusk", "arctic-light"] as const;
function normalizeTheme(value: string | null) {
  return value && supportedThemes.includes(value as typeof supportedThemes[number]) ? value : "pure-black";
}

const labels: Record<Language, { open: string; library: string; settings: string; quit: string }> = {
  en: { open: "Open Launcher", library: "Library", settings: "Settings", quit: "Quit" },
  it: { open: "Apri launcher", library: "Libreria", settings: "Impostazioni", quit: "Esci" },
  es: { open: "Abrir launcher", library: "Biblioteca", settings: "Configuración", quit: "Salir" },
  fr: { open: "Ouvrir le launcher", library: "Bibliothèque", settings: "Paramètres", quit: "Quitter" },
};

function readTheme() {
  try { return normalizeTheme(localStorage.getItem("launcher_theme")); } catch { return "pure-black"; }
}

export default function TrayMenu() {
  const { lang, setLang } = useLanguage();
  const text = labels[lang];

  const refreshPreferences = useCallback(() => {
    const theme = readTheme();
    document.documentElement.dataset.theme = theme;
    try {
      const savedLanguage = localStorage.getItem("launcher_lang");
      if ((savedLanguage === "en" || savedLanguage === "it" || savedLanguage === "es" || savedLanguage === "fr") && savedLanguage !== lang) setLang(savedLanguage);
    } catch { /* Storage can be unavailable in restricted webviews. */ }
  }, [setLang]);

  useEffect(() => {
    document.documentElement.classList.add("tray-window");
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    const handleContextMenu = (event: MouseEvent) => event.preventDefault();
    const handleKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") void getCurrentWindow().hide(); };
    window.addEventListener("contextmenu", handleContextMenu);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("focus", refreshPreferences);
    let unlisten: (() => void) | undefined;
    let disposed = false;
    void listen<{ theme?: string; lang?: Language }>("sync-ui-prefs", event => {
      if (event.payload.theme) {
        const theme = normalizeTheme(event.payload.theme);
        document.documentElement.dataset.theme = theme;
      }
      if ((event.payload.lang === "en" || event.payload.lang === "it" || event.payload.lang === "es" || event.payload.lang === "fr") && event.payload.lang !== lang) setLang(event.payload.lang);
    }).then(stop => { if (disposed) stop(); else unlisten = stop; });
    refreshPreferences();
    return () => {
      disposed = true;
      unlisten?.();
      window.removeEventListener("contextmenu", handleContextMenu);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("focus", refreshPreferences);
      document.documentElement.classList.remove("tray-window");
      document.documentElement.style.background = "";
      document.body.style.background = "";
    };
  }, [lang, refreshPreferences, setLang]);

  const openView = (view: "home" | "library" | "settings") => void invoke("tray_open_view", { view });
  const itemStyle = { color: "var(--text-primary)" } as React.CSSProperties;

  return <div className="h-screen w-full p-1.5" style={{ background: "transparent", color: "var(--text-primary)" }}>
    <div className="flex h-full flex-col justify-between overflow-hidden rounded-2xl border p-1.5 shadow-2xl backdrop-blur-2xl" style={{ background: "color-mix(in srgb, var(--bg-surface) 96%, transparent)", borderColor: "var(--border-subtle)" }}>
      <div className="flex flex-col gap-0.5">
        <button type="button" className="tray-menu-item" style={itemStyle} onClick={() => openView("home")}><AppWindow size={16} strokeWidth={1.8}/><span>{text.open}</span></button>
        <button type="button" className="tray-menu-item" style={itemStyle} onClick={() => openView("library")}><Library size={16} strokeWidth={1.8}/><span>{text.library}</span></button>
        <button type="button" className="tray-menu-item" style={itemStyle} onClick={() => openView("settings")}><Settings size={16} strokeWidth={1.8}/><span>{text.settings}</span></button>
      </div>
      <div>
        <div className="mx-1 mb-1 h-px" style={{ background: "var(--border-subtle)" }}/>
        <button type="button" className="tray-menu-item tray-menu-quit" style={{ ...itemStyle, color: "var(--text-secondary)" }} onClick={() => void invoke("tray_quit_app")}><Power size={16} strokeWidth={1.8}/><span>{text.quit}</span></button>
      </div>
    </div>
    <style>{`
      .tray-menu-item{display:flex;width:100%;height:39px;align-items:center;gap:11px;border:0;border-radius:11px;background:transparent;padding:0 11px;text-align:left;font-size:12px;font-weight:550;letter-spacing:-.1px;transition:background .15s ease,color .15s ease}
      .tray-menu-item svg{flex:0 0 auto;color:var(--accent)}
      .tray-menu-item:hover{background:var(--tray-hover)}
      .tray-menu-quit svg{color:inherit}
      .tray-menu-quit:hover{background:rgba(239,68,68,.13)!important;color:#f87171!important}
      .tray-menu-quit:hover svg{color:#f87171}
      button:focus-visible{outline:1px solid var(--accent);outline-offset:-2px}
    `}</style>
  </div>;
}
