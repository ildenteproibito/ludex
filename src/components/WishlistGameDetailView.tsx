import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type Hls from "hls.js";
import { ArrowDown, ArrowLeft, Check, ChevronLeft, ChevronRight, ExternalLink, Gamepad2, Image as ImageIcon, LoaderCircle, Pencil, Play, Trash2 } from "lucide-react";
import type { WishlistGame } from "../types";
import { assetUrl } from "../lib/assets";
import { useLanguage } from "../context/LanguageContext";
import "./WishlistGameDetailView.css";

type Requirement = { label: string; value: string };
type Trailer = { name: string; thumbnail: string; videoUrl: string; isHls: boolean };
export type WishlistFullDetails = {
  metadata: { description: string | null; releaseDate: string | null; genres: string[]; categories: string[]; requirementsMin: Requirement[]; requirementsRec: Requirement[]; supportsLang: boolean; news: { title: string; url: string; date: number; contents: string }[]; trailers: Trailer[] };
  developer: string | null; publisher: string | null; screenshots: string[]; heroPath: string | null; logoPath: string | null;
  hltbMain: number | null; hltbExtra: number | null; hltbCompletionist: number | null;
};

function Video({ src, poster }: { src: string; poster: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let hls: Hls | null = null;
    let cancelled = false;
    if (src.includes(".m3u8")) {
      void import("hls.js").then(({ default: Hls }) => {
        if (cancelled) return;
        if (Hls.isSupported()) { hls = new Hls({ enableWorker: true }); hls.loadSource(src); hls.attachMedia(video); hls.on(Hls.Events.MANIFEST_PARSED, () => void video.play().catch(() => undefined)); }
        else { video.src = src; void video.play().catch(() => undefined); }
      });
    } else { video.src = src; void video.play().catch(() => undefined); }
    return () => { cancelled = true; hls?.destroy(); video.pause(); video.removeAttribute("src"); video.load(); };
  }, [src]);
  return <video ref={ref} controls autoPlay playsInline poster={poster} onMouseDown={event => event.stopPropagation()}/>;
}

export default function WishlistGameDetailView({ game, details, loading, onBack, onEdit, onRemove, onUpdated, onOpenInstalled }: {
  game: WishlistGame; details: WishlistFullDetails | null; loading: boolean; onBack: () => void; onEdit: () => void; onRemove: () => void; onUpdated: (game: WishlistGame) => void; onOpenInstalled?: () => void;
}) {
  const { t, lang } = useLanguage();
  const [logoFailed, setLogoFailed] = useState(false);
  const [activeMedia, setActiveMedia] = useState<number | null>(null);
  const [requirementsTab, setRequirementsTab] = useState<"minimum" | "recommended">("minimum");
  const [priority, setPriority] = useState(game.priority);
  const [notes, setNotes] = useState(game.notes);
  const [saved, setSaved] = useState(true);
  const [removing, setRemoving] = useState(false);
  const [heroOverride, setHeroOverride] = useState<string | null>(null);
  const media = useMemo(() => [
    ...(details?.metadata.trailers ?? []).map(trailer => ({ kind: "trailer" as const, trailer })),
    ...(details?.screenshots ?? []).map(path => ({ kind: "image" as const, path })),
  ], [details]);
  useEffect(() => setHeroOverride(null), [game.id]);
  useEffect(() => {
    setPriority(game.priority);
    setNotes(game.notes);
    setSaved(true);
  }, [game.id, game.priority, game.notes]);
  useEffect(() => {
    const handleBack = (event: Event) => {
      if (activeMedia !== null) setActiveMedia(null);
      else onBack();
      event.preventDefault();
    };
    window.addEventListener("gamepad-back", handleBack);
    return () => window.removeEventListener("gamepad-back", handleBack);
  }, [activeMedia, onBack]);
  useEffect(() => {
    if (activeMedia === null) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActiveMedia(null);
      if (event.key === "ArrowRight") setActiveMedia(index => index === null ? null : (index + 1) % media.length);
      if (event.key === "ArrowLeft") setActiveMedia(index => index === null ? null : (index - 1 + media.length) % media.length);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeMedia, media.length]);
  const customHero = game.heroPath && details?.screenshots.includes(game.heroPath) ? game.heroPath : null;
  const heroImage = heroOverride || customHero || details?.heroPath || details?.screenshots[0] || null;
  const releaseDate = details?.metadata.releaseDate || game.releaseDateText || t("comingSoonTba");
  const description = details?.metadata.description || game.shortDescription || t("noDescription");
  const days = game.releaseDateIso ? Math.ceil((new Date(`${game.releaseDateIso}T00:00:00`).getTime() - new Date(new Date().toDateString()).getTime()) / 86400000) : null;
  const currency = game.currency || "EUR";
  const price = game.priceFormatted || (game.priceCents === null ? t("noPrice") : new Intl.NumberFormat(lang, { style: "currency", currency }).format(game.priceCents / 100));

  async function saveNotesAndPriority(nextPriority: WishlistGame["priority"] = priority, nextNotes = notes) {
    setPriority(nextPriority);
    setNotes(nextNotes);
    setSaved(false);
    try {
      const updated = await invoke<WishlistGame>("update_wishlist_game", { id: game.id, priority: nextPriority, targetPriceCents: game.targetPriceCents, notes: nextNotes, releaseDateIso: null });
      onUpdated(updated); setSaved(true);
    } catch (error) { if (import.meta.env.DEV) console.error("Salvataggio note wishlist non riuscito:", error); }
  }
  async function setBackground(path: string) {
    try { const updated = await invoke<WishlistGame>("set_wishlist_hero_image", { wishlistId: game.id, heroUrlOrPath: path }); setHeroOverride(path); onUpdated(updated); }
    catch (error) { if (import.meta.env.DEV) console.error("Impossibile impostare lo sfondo Wishlist:", error); }
  }
  async function open(url: string) { try { await invoke("open_external_url", { url }); } catch (error) { if (import.meta.env.DEV) console.error("Apertura link Wishlist non riuscita:", error); } }

  return <main className="wishlist-game-detail">
    <section className="hero-shell wgd-hero relative w-full min-w-full overflow-hidden">
      {heroImage && <img className="hero-image absolute inset-0 w-full h-full min-w-full min-h-full max-w-none object-cover object-center" src={assetUrl(heroImage)} alt=""/>}
      <div className="hero-vignette absolute inset-0 w-full h-full"/>
      <div className="wgd-topline">
        <button data-gamepad-focusable="true" onClick={onBack}><ArrowLeft size={14}/>{t("back")}</button>
        <span>Steam <i/> Wishlist</span>
        {game.isInstalled && <span className="wgd-installed">{t("inLibrary")}</span>}
      </div>
      <div className="hero-content wgd-hero-content">
        {details?.logoPath && !logoFailed ? <img className="game-official-logo" src={assetUrl(details.logoPath)} alt={game.title} onError={() => setLogoFailed(true)}/> : <h1>{game.title}</h1>}
        <p className="hero-description">{description}</p>
        <div className="hero-actions">
          <button data-gamepad-focusable="true" className="play-button" onClick={() => void open(`https://store.steampowered.com/app/${game.steamAppId}`)}><ExternalLink size={15}/>{t("openOnSteam")}</button>
          {game.isInstalled && onOpenInstalled && <button data-gamepad-focusable="true" className="hero-quick-action" onClick={onOpenInstalled}><Gamepad2 size={14}/>{t("inLibrary")}</button>}
          <button data-gamepad-focusable="true" className="hero-quick-action" onClick={onEdit}><Pencil size={14}/>{t("edit")}</button>
          <button data-gamepad-focusable="true" className="hero-quick-action" onClick={() => void open(`https://www.pcgamingwiki.com/w/index.php?search=${encodeURIComponent(game.title)}`)}>PCGamingWiki</button>
          <button data-gamepad-focusable="true" className="hero-quick-action wgd-remove" onClick={() => { if (removing) onRemove(); else setRemoving(true); }}><Trash2 size={14}/>{removing ? t("confirmRemove") : t("remove")}</button>
          <button data-gamepad-focusable="true" className="details-link" onClick={() => document.getElementById("wgd-overview")?.scrollIntoView({ behavior: "smooth" })}>{t("overview")} <ArrowDown size={14}/></button>
        </div>
      </div>
      {loading && <span className="wgd-loading"><LoaderCircle className="cw-spin" size={15}/>{t("loadingSteam")}</span>}
    </section>
    <section className="wgd-overview" id="wgd-overview">
      <header><span>{t("steam").toUpperCase()} / {t("wishlist").toUpperCase()}</span><h2>{t("overview")}</h2></header>
      <div className="wgd-layout">
        <div className="wgd-main-column">
          <article className="wgd-panel wgd-description"><h3>{game.title}</h3><p>{description}</p></article>
          <article className="wgd-panel"><div className="wgd-panel-heading"><h3><ImageIcon size={15}/>{t("mediaGallery")}</h3></div>
            {media.length ? <div className="wgd-gallery">{media.map((item, index) => <article key={item.kind === "image" ? item.path : `trailer-${index}`}>
              <button data-gamepad-focusable="true" className="wgd-media-thumb" onClick={() => setActiveMedia(index)}>{item.kind === "image" ? <img src={assetUrl(item.path)} alt="" loading="lazy" decoding="async"/> : <><img src={item.trailer.thumbnail} alt="" loading="lazy" decoding="async"/><span><Play size={22} fill="currentColor"/></span></>}</button>
              {item.kind === "image" && <button data-gamepad-focusable="true" className="wgd-set-background" onClick={() => void setBackground(item.path)}>{t("setAsBackground")}</button>}
            </article>)}</div> : <p className="wgd-empty">{loading ? t("loadingSteam") : t("noMedia")}</p>}
          </article>
        </div>
        <aside className="wgd-side-column">
          <div className="wgd-stats">
            <article><span>{t("platform")}</span><strong>Steam</strong></article>
            <article><span>{t("price")}</span><strong>{price}</strong>{game.discountPercent > 0 && <small>-{game.discountPercent}%</small>}{game.targetPriceCents !== null && <em>{t("targetPrice")}: {(game.targetPriceCents / 100).toFixed(2)} {currency}</em>}</article>
            <article><span>{t("releaseDate")}</span><strong>{releaseDate}</strong>{days !== null && days >= 0 && <em>{days === 0 ? t("todayLabel") : t("inDays").replace("{days}", String(days))}</em>}</article>
            <article><span>{t("priorityLabel")}</span><strong>{priority === "high" ? t("high") : priority === "medium" ? t("medium") : t("low")}</strong></article>
          </div>
          <article className="wgd-panel"><h3>{t("officialDetails")}</h3><dl className="wgd-official">
            {details?.developer && <div><dt>{t("developer")}</dt><dd>{details.developer}</dd></div>}
            {details?.publisher && <div><dt>{t("publisher")}</dt><dd>{details.publisher}</dd></div>}
            <div><dt>{t("releaseDate")}</dt><dd>{releaseDate}</dd></div>
            <div><dt>{lang === "it" ? "Lingua italiana" : lang === "es" ? "Idioma español" : lang === "fr" ? "Langue française" : "English language"}</dt><dd>{details ? details.metadata.supportsLang ? t("supported") : t("notSupported") : t("unavailable")}</dd></div>
          </dl>
            <div className="wgd-tags">{[...(details?.metadata.genres ?? game.genres), ...(details?.metadata.categories ?? [])].filter((value, index, all) => all.indexOf(value) === index).map(value => <span key={value}>{value}</span>)}</div>
          </article>
          {(details?.hltbMain || details?.hltbExtra || details?.hltbCompletionist) && <article className="wgd-panel"><h3>{t("hltbTitle")}</h3><div className="wgd-hltb">{details.hltbMain && <span>{t("hltbMain")} {details.hltbMain}h</span>}{details.hltbExtra && <span>{t("hltbExtra")} {details.hltbExtra}h</span>}{details.hltbCompletionist && <span>{t("hltbCompletionist")} {details.hltbCompletionist}h</span>}</div></article>}
          <article className="wgd-panel"><div className="wgd-panel-heading"><h3>{t("systemRequirements")}</h3><div className="wgd-tabs"><button data-gamepad-focusable="true" className={requirementsTab === "minimum" ? "active" : ""} onClick={() => setRequirementsTab("minimum")}>{t("minimum")}</button><button data-gamepad-focusable="true" className={requirementsTab === "recommended" ? "active" : ""} onClick={() => setRequirementsTab("recommended")}>{t("recommended")}</button></div></div>
            {(requirementsTab === "minimum" ? details?.metadata.requirementsMin : details?.metadata.requirementsRec)?.map((item, index) => <div className="wgd-requirement" key={`${item.label}-${index}`}><strong>{item.label}</strong><span>{item.value}</span></div>) ?? <p className="wgd-empty">{t("requirementsUnavailable")}</p>}
          </article>
          <article className="wgd-panel"><h3>{t("newsUpdates")}</h3>{details?.metadata.news.slice(0, 3).map((item, index) => <button data-gamepad-focusable="true" className="wgd-news" key={`${item.date}-${index}`} onClick={() => void open(item.url)}><small>{new Date(item.date * 1000).toLocaleDateString(lang)}</small><strong>{item.title}</strong></button>) ?? <p className="wgd-empty">{t("noOfficialAnnouncements")}</p>}</article>
          <article className="wgd-panel"><div className="wgd-panel-heading"><h3>{t("personalNotes")}</h3><span className="wgd-save-state">{saved ? t("saved") : t("unsaved")}</span></div>
            <label>{t("priorityLabel")}<div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 7, width: "100%" }}>{(["high", "medium", "low"] as const).map(value => <button type="button" data-gamepad-focusable="true" key={value} className={priority === value ? "cw-primary" : "cw-secondary"} style={{ borderRadius: 999, minWidth: 0, minHeight: 34, flex: 1 }} aria-pressed={priority === value} onClick={() => void saveNotesAndPriority(value, notes)}>{t(value)}</button>)}</div></label>
            <label>{t("notes")}<textarea data-gamepad-focusable="true" rows={4} value={notes} onChange={event => { setNotes(event.target.value); setSaved(false); }}/></label>
            {!saved && <button data-gamepad-focusable="true" className="wgd-save" onClick={() => void saveNotesAndPriority()}><Check size={13}/>{t("saveChanges")}</button>}
          </article>
        </aside>
      </div>
    </section>
    {activeMedia !== null && media[activeMedia] && <div className="wgd-lightbox" onMouseDown={event => { if (event.target === event.currentTarget) setActiveMedia(null); }}>
      <button data-gamepad-focusable="true" className="wgd-lightbox-arrow left" onMouseDown={event => event.stopPropagation()} onClick={() => setActiveMedia((activeMedia - 1 + media.length) % media.length)}><ChevronLeft/></button>
      {media[activeMedia].kind === "trailer" ? <Video src={media[activeMedia].trailer.videoUrl} poster={media[activeMedia].trailer.thumbnail}/> : <img onMouseDown={event => event.stopPropagation()} src={assetUrl(media[activeMedia].path)} alt={game.title} decoding="async"/>}
      <button data-gamepad-focusable="true" className="wgd-lightbox-arrow right" onMouseDown={event => event.stopPropagation()} onClick={() => setActiveMedia((activeMedia + 1) % media.length)}><ChevronRight/></button>
    </div>}
  </main>;
}
