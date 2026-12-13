import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ArrowLeft, ArrowRight, ExternalLink, Gamepad2, RefreshCw } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";

export default function EpicStoreView() {
  const { t, lang } = useLanguage();
  const containerRef = useRef<HTMLDivElement>(null);
  const navigationTimerRef = useRef<number | null>(null);
  const [ready, setReady] = useState(false);
  const [activeSection, setActiveSection] = useState<"store" | "free">("store");
  const [navigationPending, setNavigationPending] = useState(false);
  const locale = lang === "en" ? "en-US" : lang === "es" ? "es-ES" : lang;
  const storeUrl = `https://store.epicgames.com/${locale}`;
  const freeGamesUrl = `${storeUrl}/free-games`;

  useEffect(() => {
    let disposed = false;
    let hiddenByLanguage = false;
    let updating = false;
    let unlistenLanguage: (() => void) | undefined;
    let unlistenFocus: (() => void) | undefined;
    let unlistenRestore: (() => void) | undefined;
    let pendingTimer: number | null = null;
    let pendingFrame: number | null = null;
    let lastBounds: [number, number, number, number] | null = null;
    let needsShow = true;

    const syncAndShow = async () => {
      const element = containerRef.current;
      if (disposed || hiddenByLanguage || document.hidden || document.visibilityState !== "visible" || !element || updating) return;
      const rect = element.getBoundingClientRect();
      if (rect.width < 50 || rect.height < 50 || window.innerWidth < 50 || window.innerHeight < 50) return;
      const bounds: [number, number, number, number] = [rect.left, rect.top, rect.width, rect.height];
      const unchanged = lastBounds?.every((value, index) => Math.abs(value - bounds[index]) < 1) ?? false;
      if (unchanged && !needsShow) return;
      updating = true;
      try {
        await invoke("epic_webview_show", {
          x: bounds[0],
          y: bounds[1],
          width: bounds[2],
          height: bounds[3],
        });
        lastBounds = bounds;
        needsShow = false;
        if (!disposed && !hiddenByLanguage && !document.hidden) setReady(true);
        else void invoke("epic_webview_hide");
      } catch (error) {
        if (import.meta.env.DEV) console.error("Epic Store WebView non disponibile:", error);
      } finally {
        updating = false;
      }
    };

    const scheduleSync = (force = false) => {
      if (disposed) return;
      if (force) needsShow = true;
      if (pendingFrame === null) pendingFrame = requestAnimationFrame(() => {
        pendingFrame = null;
        void syncAndShow();
      });
      if (pendingTimer !== null) window.clearTimeout(pendingTimer);
      pendingTimer = window.setTimeout(() => {
        pendingTimer = null;
        void syncAndShow();
      }, 150);
    };

    const observer = new ResizeObserver(() => scheduleSync());
    if (containerRef.current) observer.observe(containerRef.current);
    const forceSync = () => scheduleSync(true);
    const scrollSync = () => scheduleSync();
    window.addEventListener("focus", forceSync);
    window.addEventListener("resize", forceSync);
    document.addEventListener("visibilitychange", forceSync);
    const mainScroll = document.querySelector(".main-scroll");
    mainScroll?.addEventListener("scroll", scrollSync, { passive: true });
    void listen<boolean>("epic-language-menu", event => {
      hiddenByLanguage = event.payload;
      if (hiddenByLanguage) {
        void invoke("epic_webview_hide");
      } else {
        forceSync();
      }
    }).then(stop => { if (disposed) stop(); else unlistenLanguage = stop; });
    void listen<boolean>("epic-main-focus", event => {
      if (event.payload) forceSync();
    }).then(stop => { if (disposed) stop(); else unlistenFocus = stop; });
    void listen("epic-webview-restore", forceSync)
      .then(stop => { if (disposed) stop(); else unlistenRestore = stop; });
    forceSync();
    return () => {
      disposed = true;
      observer.disconnect();
      window.removeEventListener("focus", forceSync);
      window.removeEventListener("resize", forceSync);
      document.removeEventListener("visibilitychange", forceSync);
      mainScroll?.removeEventListener("scroll", scrollSync);
      if (pendingFrame !== null) cancelAnimationFrame(pendingFrame);
      if (pendingTimer !== null) window.clearTimeout(pendingTimer);
      unlistenLanguage?.();
      unlistenFocus?.();
      unlistenRestore?.();
      void invoke("epic_webview_hide");
    };
  }, []);

  async function navigate(url: string, section: "store" | "free") {
    setActiveSection(section);
    setNavigationPending(true);
    if (navigationTimerRef.current !== null) window.clearTimeout(navigationTimerRef.current);
    navigationTimerRef.current = window.setTimeout(() => {
      setNavigationPending(false);
      navigationTimerRef.current = null;
    }, 800);
    try { await invoke("epic_webview_navigate", { url }); }
    catch (error) {
      if (import.meta.env.DEV) console.error("Navigazione Epic non riuscita:", error);
      setNavigationPending(false);
      if (navigationTimerRef.current !== null) window.clearTimeout(navigationTimerRef.current);
      navigationTimerRef.current = null;
    }
  }

  useEffect(() => () => {
    if (navigationTimerRef.current !== null) window.clearTimeout(navigationTimerRef.current);
  }, []);

  async function action(name: "back" | "forward" | "reload") {
    try { await invoke("epic_webview_action", { action: name }); }
    catch (error) { if (import.meta.env.DEV) console.error("Azione Epic non riuscita:", error); }
  }

  return <section className="epic-store-view">
    <style>{`.epic-store-pill{position:relative;overflow:hidden}.epic-store-pill.is-loading::after{content:"";position:absolute;top:0;left:0;width:38%;height:2px;background:var(--accent-color,currentColor);animation:epic-store-progress .8s ease-out forwards;pointer-events:none}@keyframes epic-store-progress{from{transform:translateX(-110%)}to{transform:translateX(280%)}}`}</style>
    <nav className="epic-store-toolbar" aria-label={t("epicStore")}>
      <div className="epic-store-history">
        <button type="button" disabled={!ready} onClick={() => void action("back")} aria-label={t("epicBack")}><ArrowLeft size={15}/></button>
        <button type="button" disabled={!ready} onClick={() => void action("forward")} aria-label={t("epicForward")}><ArrowRight size={15}/></button>
        <button type="button" disabled={!ready} onClick={() => void action("reload")} aria-label={t("epicReload")}><RefreshCw size={14}/></button>
      </div>
      <span className="epic-store-divider"/>
      <button type="button" disabled={!ready} className={`epic-store-pill${activeSection === "store" ? " active" : ""}${navigationPending && activeSection === "store" ? " is-loading" : ""}`} onClick={() => void navigate(storeUrl, "store")}><Gamepad2 size={14}/>{t("epicStore")}</button>
      <button type="button" disabled={!ready} className={`epic-store-pill${activeSection === "free" ? " active" : ""}${navigationPending && activeSection === "free" ? " is-loading" : ""}`} onClick={() => void navigate(freeGamesUrl, "free")}>{t("epicFreeGames")}</button>
      <button type="button" className="epic-store-browser" onClick={() => void invoke("open_external_url", { url: storeUrl })}><ExternalLink size={14}/>{t("epicOpenBrowser")}</button>
    </nav>
    <div ref={containerRef} className="epic-store-webview" aria-label={t("epicStore")}/>
  </section>;
}
