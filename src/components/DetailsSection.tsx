import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AnimatePresence, motion } from "framer-motion";
import type Hls from "hls.js";
import { ChevronLeft, ChevronRight, Clock3, Cpu, ExternalLink, Folder, Gamepad2, HardDrive, Image as ImageIcon, Info, Laptop, Maximize2, MemoryStick, Monitor, Play, RefreshCw } from "lucide-react";
import type { CompletionStatus, Game, GameNews, GameRequirements, RequirementSpec, ReviewSummary, SteamDetails, Trailer } from "../types";
import { assetUrl } from "../lib/assets";
import { useLanguage, type LocalizedGameMetadata, type TranslationKey } from "../context/LanguageContext";

type MediaItem = { kind: "trailer"; trailer: Trailer } | { kind: "image"; path: string };
const EMPTY_DETAILS: SteamDetails = { requirements: { minimum: [], recommended: [] }, trailers: [], news: [], genres: [], features: [], developer: null, publisher: null, releaseDate: null, supportsItalian: false, reviewSummary: null };
const STATUS_OPTIONS: { value: CompletionStatus; labelKey: TranslationKey }[] = [
  { value: "da_iniziare", labelKey: "start" },
  { value: "in_corso", labelKey: "inProgress" },
  { value: "completato", labelKey: "completed" },
  { value: "100_percento", labelKey: "hundredPercent" },
  { value: "in_pausa", labelKey: "paused" },
];

function TrailerPlayer({ src, poster }: { src: string; poster: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;
    let hls: Hls | null = null;
    if (src.includes(".m3u8")) {
      void import("hls.js").then(({ default: HlsPlayer }) => {
        if (cancelled) return;
        if (HlsPlayer.isSupported()) {
          hls = new HlsPlayer({ enableWorker: true, lowLatencyMode: false });
          hls.loadSource(src);
          hls.attachMedia(video);
          hls.on(HlsPlayer.Events.MANIFEST_PARSED, () => { void video.play().catch(() => undefined); });
        } else {
          video.src = src;
          void video.play().catch(() => undefined);
        }
      }).catch(error => { if (import.meta.env.DEV) console.error("Lettore HLS non disponibile:", error); });
      return () => { cancelled = true; hls?.destroy(); video.pause(); video.removeAttribute("src"); video.load(); };
    }
    video.src = src;
    void video.play().catch(() => undefined);
    return () => { cancelled = true; video.pause(); video.removeAttribute("src"); video.load(); };
  }, [src]);
  return <video ref={videoRef} className="lightbox-video" poster={poster} controls autoPlay playsInline onMouseDown={event => event.stopPropagation()}/>;
}

function formatBytes(bytes: number | null) {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return null;
  if (bytes === 0) return "0 MB";
  return bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${(bytes / 1024 ** 2).toFixed(0)} MB`;
}

function formatPlaytime(minutes: number) {
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return `${minutes}m`;
}

function formatReviews(summary: ReviewSummary, locale: string, reviewsLabel: string) {
  return `${summary.reviewScoreDesc} · ${Math.round(summary.positivePercent)}% (${summary.totalReviews.toLocaleString(locale)} ${reviewsLabel})`;
}

function cleanExcerpt(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

export default function DetailsSection({ game, onHero, onGameUpdated }: { game: Game | null; onHero: (path: string) => void; onGameUpdated: (gameId: number, updates: Partial<Game>) => void }) {
  const { t, lang } = useLanguage();
  const locale = lang === "it" ? "it-IT" : lang === "es" ? "es-ES" : lang === "fr" ? "fr-FR" : "en-US";
  const [active, setActive] = useState<number | null>(null);
  const [details, setDetails] = useState<SteamDetails>(EMPTY_DETAILS);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [localizedMeta, setLocalizedMeta] = useState<LocalizedGameMetadata | null>(null);
  const [localizedMetaKey, setLocalizedMetaKey] = useState<string | null>(null);
  const [localizedLoading, setLocalizedLoading] = useState(false);
  const [requirementsTab, setRequirementsTab] = useState<"minimum" | "recommended">("minimum");
  const [completionStatus, setCompletionStatus] = useState<CompletionStatus>(game?.completionStatus ?? "da_iniziare");
  const [notes, setNotes] = useState(game?.personalNotes ?? "");
  const [notesSaved, setNotesSaved] = useState(true);
  const [hltb, setHltb] = useState<{ main: number | null; extra: number | null; completionist: number | null } | null>(null);
  const [hltbLoading, setHltbLoading] = useState(false);
  const detailsRequestId = useRef(0);

  const media = useMemo<MediaItem[]>(() => game ? [
    ...details.trailers.map(trailer => ({ kind: "trailer" as const, trailer })),
    ...[...game.heroGallery, ...game.screenshots].filter((path, index, all) => all.indexOf(path) === index).map(path => ({ kind: "image" as const, path })),
  ] : [], [game, details.trailers]);

  async function loadDetails(force = false, requestId?: number) {
    const activeRequestId = requestId ?? ++detailsRequestId.current;
    if (!game || !game.sourceId.startsWith("steam:")) return;
    if (!force && game.trailers.length && game.news.length && game.genres.length && game.developer && game.publisher && game.reviewSummary) return;
    setDetailsLoading(true);
    try {
      const result = await invoke<SteamDetails>("fetch_game_details", { gameId: game.id });
      if (activeRequestId !== detailsRequestId.current) return;
      setDetails(result);
      setRequirementsTab(result.requirements.minimum.length ? "minimum" : "recommended");
      onGameUpdated(game.id, {
        requirementsMin: result.requirements.minimum, requirementsRec: result.requirements.recommended,
        trailers: result.trailers, news: result.news, genres: result.genres, features: result.features,
        developer: result.developer, publisher: result.publisher, releaseDate: result.releaseDate,
        supportsItalian: result.supportsItalian, reviewSummary: result.reviewSummary,
      });
    } catch (error) {
      if (activeRequestId === detailsRequestId.current && import.meta.env.DEV) console.error("Impossibile recuperare i metadati ufficiali Steam:", error);
    } finally {
      if (activeRequestId === detailsRequestId.current) setDetailsLoading(false);
    }
  }

  useEffect(() => {
    const requestId = ++detailsRequestId.current;
    setDetailsLoading(false);
    setActive(null);
    setHltb(game ? {
      main: game.hltbMain ?? null,
      extra: game.hltbExtra ?? null,
      completionist: game.hltbCompletionist ?? null,
    } : null);
    setDetails({
      requirements: { minimum: game?.requirementsMin ?? [], recommended: game?.requirementsRec ?? [] },
      trailers: game?.trailers ?? [], news: game?.news ?? [], genres: game?.genres ?? [], features: game?.features ?? [],
      developer: game?.developer ?? null, publisher: game?.publisher ?? null, releaseDate: game?.releaseDate ?? null,
      supportsItalian: game?.supportsItalian ?? false, reviewSummary: game?.reviewSummary ?? null,
    });
    setCompletionStatus(game?.completionStatus ?? "da_iniziare");
    setNotes(game?.personalNotes ?? "");
    setRequirementsTab(game?.requirementsMin.length ? "minimum" : "recommended");
    if (game?.sourceId.startsWith("steam:") && (!game.trailers.length || !game.news.length || !game.genres.length || !game.developer || !game.publisher || !game.reviewSummary)) void loadDetails(false, requestId);
    return () => { if (detailsRequestId.current === requestId) detailsRequestId.current += 1; };
  }, [game?.id]);

  useEffect(() => {
    const closeLightbox = (event: Event) => {
      if (active !== null) {
        event.preventDefault();
        setActive(null);
      }
    };
    window.addEventListener("gamepad-back", closeLightbox);
    return () => window.removeEventListener("gamepad-back", closeLightbox);
  }, [active]);

  useEffect(() => {
    if (!game) return;
    let cancelled = false;
    if (!game.diskSizeBytes || game.diskSizeBytes <= 0) {
      void invoke<number | null>("calculate_game_disk_size", { gameId: game.id }).then(bytes => {
        if (!cancelled && bytes !== null) onGameUpdated(game.id, { diskSizeBytes: bytes });
      }).catch(() => undefined);
    }
    if (game.hltbMain == null) {
      setHltbLoading(true);
      void invoke<{ main: number | null; extra: number | null; completionist: number | null } | null>("get_game_hltb", { gameId: game.id }).then(result => {
        if (!cancelled && result) {
          setHltb(result);
          onGameUpdated(game.id, { hltbMain: result.main, hltbExtra: result.extra, hltbCompletionist: result.completionist });
        }
      }).catch(() => undefined).finally(() => { if (!cancelled) setHltbLoading(false); });
    } else {
      setHltbLoading(false);
    }
    return () => { cancelled = true; };
  }, [game?.id]);

  useEffect(() => {
    let cancelled = false;
    if (!game?.sourceId.startsWith("steam:")) {
      setLocalizedMeta(null);
      setLocalizedMetaKey(null);
      setLocalizedLoading(false);
      return () => { cancelled = true; };
    }
    setLocalizedMeta(null);
    setLocalizedMetaKey(null);
    setLocalizedLoading(true);
    invoke<LocalizedGameMetadata>("get_game_localized_metadata", { gameId: game.id, lang })
      .then(metadata => {
        if (cancelled) return;
        setLocalizedMeta(metadata);
        setLocalizedMetaKey(`${game.id}:${lang}`);
        setDetails(current => ({ ...current, trailers: metadata.trailers }));
        onGameUpdated(game.id, { trailers: metadata.trailers });
        setRequirementsTab(metadata.requirementsMin.length ? "minimum" : "recommended");
      })
      .catch(error => {
        if (!cancelled && import.meta.env.DEV) console.error("Metadati localizzati Steam non disponibili:", error);
      })
      .finally(() => { if (!cancelled) setLocalizedLoading(false); });
    return () => { cancelled = true; };
  }, [game?.id, lang]);

  useEffect(() => {
    if (active === null) return;
    const handle = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActive(null);
      if (event.key === "ArrowRight") setActive(index => index === null ? null : (index + 1) % media.length);
      if (event.key === "ArrowLeft") setActive(index => index === null ? null : (index - 1 + media.length) % media.length);
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [active, media.length]);

  async function saveNotes() {
    if (!game) return;
    setNotesSaved(false);
    try {
      await invoke("update_game_notes", { gameId: game.id, notes });
      setNotesSaved(true);
      onGameUpdated(game.id, { personalNotes: notes });
    } catch (error) {
      if (import.meta.env.DEV) console.error("Impossibile salvare le note personali:", error);
    }
  }

  async function changeStatus(status: CompletionStatus) {
    if (!game) return;
    setCompletionStatus(status);
    try { await invoke("update_game_status", { gameId: game.id, status }); onGameUpdated(game.id, { completionStatus: status }); }
    catch (error) { if (import.meta.env.DEV) console.error("Impossibile aggiornare lo stato del gioco:", error); }
  }

  async function openNews(url: string) {
    try { await invoke("open_external_url", { url }); }
    catch (error) { if (import.meta.env.DEV) console.error("Impossibile aprire la notizia Steam:", error); }
  }

  async function openHowLongToBeat() {
    try { await invoke("open_external_url", { url: "https://howlongtobeat.com/" }); }
    catch (error) { if (import.meta.env.DEV) console.error("Impossibile aprire HowLongToBeat:", error); }
  }

  if (!game) return <section className="details-section"><h2>{t("overview")}</h2><p>{t("noGamesInLibrary")}</p></section>;
  const date = game.lastPlayed ? new Date(game.lastPlayed.replace(" ", "T")) : null;
  const isSteamGame = game.sourceId.startsWith("steam:");
  const localizedMetaIsCurrent = localizedMetaKey === `${game.id}:${lang}`;
  const currentLocalizedMeta = localizedMetaIsCurrent ? localizedMeta : null;
  const requirements: GameRequirements = isSteamGame
    ? { minimum: currentLocalizedMeta?.requirementsMin ?? [], recommended: currentLocalizedMeta?.requirementsRec ?? [] }
    : details.requirements;
  const availableTabs = (["minimum", "recommended"] as const).filter(tab => requirements[tab].length > 0);
  const activeRequirements = requirements[requirementsTab];
  const requirementIcon = (label: string) => {
    const key = label.toLocaleLowerCase(lang);
    if (/cpu|processore|processor|procesador|processeur/.test(key)) return Cpu;
    if (/gpu|video|grafica|gráfica|graphics|graphique|directx|display|schermo/.test(key)) return Monitor;
    if (/ram|memoria|memory|mémoire/.test(key)) return MemoryStick;
    if (/disco|archiviazione|storage|espacio|almacenamiento|stockage|disque|hard drive/.test(key)) return HardDrive;
    if (/sistema operativo|operating system|système d'exploitation|os/.test(key)) return Laptop;
    return Info;
  };
  const diskSize = formatBytes(game.diskSizeBytes);
  const review = isSteamGame ? currentLocalizedMeta?.reviewSummary ?? null : details.reviewSummary;
  const releaseDate = isSteamGame ? currentLocalizedMeta?.releaseDate : details.releaseDate;
  const displayedGenres = isSteamGame ? currentLocalizedMeta?.genres ?? [] : details.genres;
  const displayedCategories = isSteamGame ? currentLocalizedMeta?.categories ?? [] : details.features;
  const displayedNews = isSteamGame ? currentLocalizedMeta?.news ?? [] : details.news;
  const displayedDescription = isSteamGame ? currentLocalizedMeta?.description : game.description;

  return <section className="details-section" id="details">
    <div className="section-heading"><div><h2>{t("overview")}</h2></div></div>
    <div className="details-layout">
      <div className="details-copy glass-panel">
        <h3>{game.title}</h3>
        {localizedLoading && isSteamGame ? <p style={{ opacity: .45, transition: "opacity 180ms ease" }}><span className="inline-block h-3 w-3/4 animate-pulse rounded bg-white/15" aria-label={t("loadingSteam")}/></p> : displayedDescription?.trim() && <p style={{ opacity: localizedLoading ? .45 : 1, transition: "opacity 180ms ease" }}>{displayedDescription.trim()}</p>}
        <div className="thumb-heading"><ImageIcon size={15}/> {t("mediaGallery")}</div>
        {media.length ? <div className="media-gallery">{media.map((item, index) => item.kind === "trailer" ? <article className="media-card" key={`${game.id}-trailer-${index}`}>
          <button className="media-preview trailer-preview" onClick={() => setActive(index)} aria-label={`${t("playTrailer")} ${item.trailer.name}`}>
            <img src={item.trailer.thumbnail} alt={item.trailer.name} loading="lazy"/>
            <span className="trailer-badge">{t("trailer")}</span><span className="trailer-play"><Play size={23} fill="currentColor"/></span>
          </button>
          <div className="media-card-footer"><span>{item.trailer.name}</span><span>{t("officialVideo")}</span></div>
        </article> : <article className={`media-card ${item.path === game.heroPath ? "is-active" : ""}`} key={`${game.id}-${item.path}`}>
          <button className="media-preview" onClick={() => setActive(index)} aria-label={`${t("openScreenshot")} ${game.title}`}><img src={assetUrl(item.path, game.updatedAt)} alt={`${t("openScreenshot")} ${game.title}`} loading="lazy"/><Maximize2 size={16}/></button>
          <div className="media-card-footer">{item.path === game.heroPath ? <span style={{ marginLeft: "auto" }}>{t("activeBackground")}</span> : <button style={{ marginLeft: "auto" }} onClick={() => onHero(item.path)}>{t("setAsBackground")}</button>}</div>
        </article>)}</div> : <div className="media-empty">{t("noMedia")}</div>}
      </div>

      <div className="metadata-column">
        <div className="metadata-grid">
          <article className="meta-card"><div className="meta-icon"><Gamepad2 size={17}/></div><span>{t("platform").toUpperCase()}</span><strong>{game.platform}</strong>{review && <small className="review-chip">{formatReviews(review, locale, t("reviews"))}</small>}</article>
          <article className="meta-card"><div className="meta-icon"><Clock3 size={17}/></div><span>{t("playtime").toUpperCase()}</span><strong>{formatPlaytime(game.playtimeMinutes)}</strong><small>{game.sessionCount} {t("sessions")}</small></article>
          <article className="meta-card"><div className="meta-icon"><HardDrive size={17}/></div><span>{t("diskSpace").toUpperCase()}</span><strong>{diskSize ?? t("unavailable")}</strong></article>
          <article className="meta-card"><div className="meta-icon"><Clock3 size={17}/></div><span>{t("lastPlayed").toUpperCase()}</span><strong>{date ? date.toLocaleDateString(locale) : t("neverPlayed")}</strong><small>{date ? date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }) : ""}</small></article>
          <article className="meta-card meta-path"><div className="meta-icon"><Folder size={17}/></div><span>{t("installFolder").toUpperCase()}</span><strong>{game.installPath ?? game.executable}</strong></article>
        </div>

        {game.sourceId.startsWith("steam:") && <section className="requirements-card" aria-label={t("officialDetails")}>
          <header className="requirements-heading"><h3>{t("officialDetails")}</h3></header>
          <div className="official-details-grid">
            {details.developer && <div><span>{t("developer")}</span><strong>{details.developer}</strong></div>}
            {details.publisher && <div><span>{t("publisher")}</span><strong>{details.publisher}</strong></div>}
            {releaseDate && <div><span>{t("releaseDate")}</span><strong>{releaseDate}</strong></div>}
            {isSteamGame && <div style={{ opacity: localizedLoading ? .45 : 1, transition: "opacity 180ms ease" }}><span>{t("italianLanguage")}</span><strong>{currentLocalizedMeta ? currentLocalizedMeta.supportsLang ? t("supported") : t("notSupported") : localizedLoading ? t("loadingSteam") : t("unavailable")}</strong></div>}
          </div>
          {(displayedGenres.length > 0 || displayedCategories.length > 0) && <div className="official-tags" style={{ opacity: localizedLoading ? .45 : 1, transition: "opacity 180ms ease" }}>{[...displayedGenres, ...displayedCategories].filter((tag, index, all) => all.indexOf(tag) === index).slice(0, 8).map(tag => <span key={tag}>{tag}</span>)}</div>}
          {(detailsLoading || localizedLoading) && <div className="metadata-loading">{t("loadingSteam")}</div>}
          {game.sourceId.startsWith("steam:") && !detailsLoading && !details.developer && !details.publisher && !details.releaseDate && !details.genres.length && <button className="metadata-retry" onClick={() => void loadDetails(true)}><RefreshCw size={13}/> {t("retryDetails")}</button>}
        </section>}

        <section className="requirements-card hltb-card" aria-label={t("hltbTitle")}>
          <header className="requirements-heading"><h3>{t("hltbTitle")}</h3><button className="metadata-retry" style={{ marginTop: 0 }} onClick={() => void openHowLongToBeat()}><ExternalLink size={12}/>{t("hltbOpen")}</button></header>
          <p className="hltb-description">{t("hltbDescription")}</p>
          {hltbLoading ? <div className="hltb-empty"><Clock3 size={14}/><span>{t("loadingSteam")}</span></div> : hltb && (hltb.main != null || hltb.extra != null || hltb.completionist != null) ? <div className="hltb-row" style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }}><Clock3 size={14}/>{hltb.main != null && <span>{t("hltbMain")}: {hltb.main}h</span>}{hltb.extra != null && <span>{t("hltbExtra")}: {hltb.extra}h</span>}{hltb.completionist != null && <span>{t("hltbCompletionist")}: {hltb.completionist}h</span>}</div> : <div className="hltb-empty"><Clock3 size={14}/><span>{t("unavailable")}</span></div>}
        </section>

        <section className="requirements-card" aria-label={t("systemRequirements")}>
          <header className="requirements-heading">
            <h3>{t("systemRequirements")}</h3>
            {availableTabs.length > 1 && <div className="requirements-tabs" role="tablist" aria-label={t("requirementType")}>
              {availableTabs.map(tab => <button key={tab} type="button" role="tab" aria-selected={requirementsTab === tab} className={requirementsTab === tab ? "active" : ""} onClick={() => setRequirementsTab(tab)}>{tab === "minimum" ? t("minimum") : t("recommended")}</button>)}
            </div>}
          </header>
          {(detailsLoading || localizedLoading) && !availableTabs.length ? <div className="requirements-skeleton" aria-label={t("loadingSteam")}><i/><i/><i/><i/></div>
            : activeRequirements.length > 0 ? <div className="requirements-list">{activeRequirements.map((item: RequirementSpec, index) => {
              const Icon = requirementIcon(item.label);
              return <article className="requirement-row" key={`${requirementsTab}-${item.label}-${index}`}><div className="requirement-label"><Icon size={14}/><span>{item.label}</span></div><p>{item.value}</p></article>;
            })}</div>
            : <div className="requirements-empty"><p>{t("requirementsUnavailable")}</p><button type="button" onClick={() => void loadDetails(true)} disabled={detailsLoading} aria-label={t("retryRequirements")}><RefreshCw size={14}/></button></div>}
        </section>

        {isSteamGame && <section className="requirements-card" aria-label={t("newsUpdates")}>
          <header className="requirements-heading"><h3>{t("newsUpdates")}</h3><span className="news-source">Steam</span></header>
          {displayedNews.length > 0 ? <div className="official-news-list" style={{ opacity: localizedLoading ? .45 : 1, transition: "opacity 180ms ease" }}>{displayedNews.slice(0, 3).map((item: GameNews, index) => <button className="official-news-row" key={`${item.date}-${index}`} onClick={() => void openNews(item.url)}>
            <span className="official-news-date">{new Date(item.date * 1000).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" })}</span>
            <strong>{item.title}</strong>
            {cleanExcerpt(item.contents) && <span className="official-news-excerpt">{cleanExcerpt(item.contents)}</span>}
          </button>)}</div> : !localizedLoading && currentLocalizedMeta && <p className="official-news-empty">{t("noOfficialAnnouncements")}</p>}
        </section>}

        <section className="requirements-card" aria-label={t("personalNotes")}>
          <header className="requirements-heading"><h3>{t("status")}</h3></header>
          <div className="completion-pills">{STATUS_OPTIONS.map(option => <button key={option.value} className={completionStatus === option.value ? "active" : ""} onClick={() => void changeStatus(option.value)}>{t(option.labelKey)}</button>)}</div>
          <div className="personal-notes-heading"><h3>{t("personalNotes")}</h3><span>{notesSaved ? t("saved") : t("unsaved")}</span></div>
          <textarea className="personal-notes" value={notes} onChange={event => { setNotes(event.target.value); setNotesSaved(false); }} onBlur={() => void saveNotes()} placeholder="" rows={4}/>
        </section>
      </div>
    </div>

    <AnimatePresence>{active !== null && media[active] && <motion.div className="lightbox" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={event => { if (event.target === event.currentTarget) setActive(null); }}>
      <button className="lightbox-arrow lightbox-prev" onMouseDown={event => event.stopPropagation()} onClick={() => setActive((active - 1 + media.length) % media.length)} aria-label={t("previousItem")}><ChevronLeft/></button>
      {media[active].kind === "trailer" ? <TrailerPlayer key={media[active].trailer.videoUrl} src={media[active].trailer.videoUrl} poster={media[active].trailer.thumbnail}/> : <motion.img key={media[active].path} onMouseDown={event => event.stopPropagation()} src={assetUrl(media[active].path, game.updatedAt)} alt={`Screenshot di ${game.title}`} decoding="async" onError={() => { if (import.meta.env.DEV) console.error("Screenshot non disponibile."); }} initial={{ opacity: .4, scale: .985 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: .2}}/>}
      <button className="lightbox-arrow lightbox-next" onMouseDown={event => event.stopPropagation()} onClick={() => setActive((active + 1) % media.length)} aria-label={t("nextItem")}><ChevronRight/></button>
    </motion.div>}</AnimatePresence>
  </section>;
}
