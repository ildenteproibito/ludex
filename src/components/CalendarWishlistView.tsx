import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarDays, ChevronLeft, ChevronRight, ExternalLink, Plus, RefreshCw, Search, X, Clock3, Tag, Trash2, Pencil, Check, LoaderCircle } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { assetUrl } from "../lib/assets";
import type { CalendarEvent, SteamSearchResult, WishlistGame } from "../types";
import type { WishlistFullDetails } from "./WishlistGameDetailView";
import "./CalendarWishlistView.css";

const WishlistGameDetailView = lazy(() => import("./WishlistGameDetailView"));

type Tab = "calendar" | "wishlist";
type Filter = "all" | "sale" | "upcoming" | "released" | "high";
type Sort = "release" | "priority" | "discount" | "price" | "added";
type EventDraft = { title: string; eventDate: string; category: string; url: string; notes: string };

const todayIso = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const dateFromIso = (value: string) => new Date(`${value}T00:00:00`);
const isoFromDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const money = (cents: number | null, currency: string, lang: string) => cents === null ? "" : new Intl.NumberFormat(lang, { style: "currency", currency: currency || "EUR" }).format(cents / 100);

export default function CalendarWishlistView({ onOpenInstalled }: { onOpenInstalled?: (steamAppId: number) => void }) {
  const { lang, t } = useLanguage();
  const [tab, setTab] = useState<Tab>("calendar");
  const [wishlist, setWishlist] = useState<WishlistGame[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SteamSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [addingId, setAddingId] = useState<number | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("release");
  const [selectedGame, setSelectedGame] = useState<WishlistGame | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [detailGame, setDetailGame] = useState<WishlistGame | null>(null);
  const [detailOrigin, setDetailOrigin] = useState<Tab>("calendar");
  const [fullDetails, setFullDetails] = useState<WishlistFullDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [priorityDraft, setPriorityDraft] = useState<WishlistGame["priority"]>("medium");
  const [targetDraft, setTargetDraft] = useState("");
  const [notesDraft, setNotesDraft] = useState("");
  const [dateDraft, setDateDraft] = useState("");
  const [dateOnlyEdit, setDateOnlyEdit] = useState(false);
  const [editDescription, setEditDescription] = useState("");
  const [savingGame, setSavingGame] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [month, setMonth] = useState(() => { const date = new Date(); return new Date(date.getFullYear(), date.getMonth(), 1); });
  const [eventOpen, setEventOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [eventDraft, setEventDraft] = useState<EventDraft>({ title: "", eventDate: todayIso(), category: "event", url: "", notes: "" });
  const [savingEvent, setSavingEvent] = useState(false);
  const [error, setError] = useState("");

  async function loadData(isCancelled: () => boolean = () => false) {
    setLoading(true);
    try {
      const [games, calendar] = await Promise.all([invoke<WishlistGame[]>("get_wishlist_games"), invoke<CalendarEvent[]>("get_calendar_events")]);
      if (isCancelled()) return;
      setWishlist(games); setEvents(calendar); setError("");
    } catch (reason) { if (!isCancelled()) setError(String(reason)); }
    finally { if (!isCancelled()) setLoading(false); }
  }

  useEffect(() => {
    let cancelled = false;
    void loadData(() => cancelled);
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    void listen("wishlist-installed-refresh", () => {
      void invoke<WishlistGame[]>("get_wishlist_games")
        .then(games => { if (!disposed) setWishlist(games); })
        .catch(reason => { if (!disposed) setError(String(reason)); });
    }).then(stop => { if (disposed) stop(); else unlisten = stop; });
    return () => { disposed = true; unlisten?.(); };
  }, []);

  useEffect(() => {
    const term = query.trim();
    let cancelled = false;
    if (!addOpen || !term) { setResults([]); setSearching(false); return () => { cancelled = true; }; }
    setSearching(true);
    const timer = window.setTimeout(() => {
      void invoke<SteamSearchResult[]>("search_steam_store", { query: term, lang })
        .then(value => { if (!cancelled) setResults(value); })
        .catch(reason => { if (!cancelled) setError(String(reason)); })
        .finally(() => { if (!cancelled) setSearching(false); });
    }, 350);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query, lang, addOpen]);

  async function addGame(appId: number) {
    setAddingId(appId); setError("");
    try {
      const game = await invoke<WishlistGame>("add_wishlist_game", { steamAppId: appId, lang });
      setWishlist(current => [game, ...current.filter(item => item.id !== game.id)]);
      setResults(current => current.map(item => item.steamAppId === appId ? { ...item, alreadyAdded: true } : item));
    } catch (reason) { setError(String(reason)); }
    finally { setAddingId(null); }
  }

  async function refreshPrices() {
    setRefreshing(true); setError("");
    try { setWishlist(await invoke<WishlistGame[]>("refresh_wishlist_metadata", { lang })); }
    catch (reason) { setError(String(reason)); }
    finally { setRefreshing(false); }
  }

  function openGame(game: WishlistGame, setDate = false) {
    if (setDate) { openEditGame(game, true); return; }
    setDetailOrigin(tab);
    setDetailGame(game);
  }

  function openEditGame(game: WishlistGame, setDate = false) {
    setDateOnlyEdit(setDate);
    setSelectedGame(game);
    setIsEditOpen(true);
  }

  function closeEditGame() {
    if (!savingGame) setIsEditOpen(false);
  }

  useEffect(() => {
    if (!isEditOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !savingGame) {
        event.preventDefault();
        setIsEditOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isEditOpen, savingGame]);

  useEffect(() => {
    if (!selectedGame) return;
    setPriorityDraft(selectedGame.priority);
    setTargetDraft(selectedGame.targetPriceCents === null ? "" : (selectedGame.targetPriceCents / 100).toFixed(2));
    setNotesDraft(selectedGame.notes);
    setDateDraft(dateOnlyEdit ? "" : selectedGame.releaseDateIso ?? "");
  }, [selectedGame?.id, selectedGame?.priority, selectedGame?.targetPriceCents, selectedGame?.notes, selectedGame?.releaseDateIso, dateOnlyEdit]);

  useEffect(() => {
    if (!selectedGame) { setEditDescription(""); return; }
    let cancelled = false;
    const fallback = selectedGame.shortDescription || t("noDescription");
    setEditDescription(fallback);
    void invoke<WishlistFullDetails>("get_wishlist_game_full_details", { wishlistId: selectedGame.id, lang })
      .then(details => { if (!cancelled) setEditDescription(details.metadata.description || fallback); })
      .catch(() => { if (!cancelled) setEditDescription(fallback); });
    return () => { cancelled = true; };
  }, [selectedGame?.id, lang]);

  useEffect(() => {
    if (!detailGame) { setFullDetails(null); setDetailsLoading(false); return; }
    let cancelled = false;
    setFullDetails(null); setDetailsLoading(true);
    invoke<WishlistFullDetails>("get_wishlist_game_full_details", { wishlistId: detailGame.id, lang })
      .then(details => { if (!cancelled) setFullDetails(details); })
      .catch(reason => { if (!cancelled) setError(String(reason)); })
      .finally(() => { if (!cancelled) setDetailsLoading(false); });
    return () => { cancelled = true; };
  }, [detailGame?.id, lang]);

  function applyWishlistUpdate(updated: WishlistGame) {
    setWishlist(current => current.map(game => game.id === updated.id ? updated : game));
    setSelectedGame(current => current?.id === updated.id ? updated : current);
    setDetailGame(current => current?.id === updated.id ? updated : current);
  }

  async function persistWishlistGame(game: WishlistGame, priority: WishlistGame["priority"], targetPriceCents: number | null, notes: string, releaseDateIso: string | null) {
    const updated = await invoke<WishlistGame>("update_wishlist_game", { id: game.id, priority, targetPriceCents, notes, releaseDateIso });
    applyWishlistUpdate(updated);
    return updated;
  }

  async function saveGame() {
    if (!selectedGame) return;
    const target = targetDraft.trim() ? Math.round(Number(targetDraft.replace(",", ".")) * 100) : null;
    if (target !== null && (!Number.isFinite(target) || target < 0)) { setError(t("invalidTargetPrice")); return; }
    setSavingGame(true);
    try {
      await persistWishlistGame(selectedGame, priorityDraft, target, notesDraft, dateDraft || null);
      setDateOnlyEdit(false);
      setError("");
      setIsEditOpen(false);
    } catch (reason) { setError(String(reason)); }
    finally { setSavingGame(false); }
  }

  async function removeGame(game: WishlistGame) {
    if (confirmDelete !== game.id) { setConfirmDelete(game.id); return; }
    try { await invoke("delete_wishlist_game", { id: game.id }); setWishlist(current => current.filter(item => item.id !== game.id)); setConfirmDelete(null); if (selectedGame?.id === game.id) setSelectedGame(null); if (detailGame?.id === game.id) setDetailGame(null); }
    catch (reason) { setError(String(reason)); }
  }

  async function removeGameConfirmed(game: WishlistGame) {
    try { await invoke("delete_wishlist_game", { id: game.id }); setWishlist(current => current.filter(item => item.id !== game.id)); setConfirmDelete(null); setDetailGame(null); }
    catch (reason) { setError(String(reason)); }
  }

  function openEvent(date = todayIso(), event?: CalendarEvent) {
    setEditingEvent(event ?? null);
    setEventDraft(event ? { title: event.title, eventDate: event.eventDate, category: event.category, url: event.url, notes: event.notes } : { title: "", eventDate: date, category: "event", url: "", notes: "" });
    setEventOpen(true);
  }

  async function saveEvent() {
    setSavingEvent(true);
    try {
      const saved = editingEvent
        ? await invoke<CalendarEvent>("update_calendar_event", { id: editingEvent.id, ...eventDraft })
        : await invoke<CalendarEvent>("add_calendar_event", eventDraft);
      setEvents(current => editingEvent ? current.map(item => item.id === saved.id ? saved : item) : [...current, saved]); setEventOpen(false); setError("");
    } catch (reason) { setError(String(reason)); }
    finally { setSavingEvent(false); }
  }

  async function deleteEvent(id: number) {
    try { await invoke("delete_calendar_event", { id }); setEvents(current => current.filter(item => item.id !== id)); setEventOpen(false); }
    catch (reason) { setError(String(reason)); }
  }

  async function openSteam(appId: number) {
    await invoke("open_external_url", { url: `https://store.steampowered.com/app/${appId}` });
  }

  const visibleWishlist = useMemo(() => {
    const now = todayIso();
    const filtered = wishlist.filter(game => {
      if (filter === "sale") return game.discountPercent > 0;
      if (filter === "upcoming") return game.comingSoon || Boolean(game.releaseDateIso && game.releaseDateIso >= now);
      if (filter === "released") return Boolean(game.releaseDateIso && game.releaseDateIso < now);
      if (filter === "high") return game.priority === "high";
      return true;
    });
    return filtered.sort((a, b) => {
      if (sort === "priority") return ["high", "medium", "low"].indexOf(a.priority) - ["high", "medium", "low"].indexOf(b.priority);
      if (sort === "discount") return b.discountPercent - a.discountPercent;
      if (sort === "price") return (a.priceCents ?? Number.MAX_SAFE_INTEGER) - (b.priceCents ?? Number.MAX_SAFE_INTEGER);
      if (sort === "added") return b.addedAt - a.addedAt;
      return (a.releaseDateIso ?? "9999-12-31").localeCompare(b.releaseDateIso ?? "9999-12-31");
    });
  }, [wishlist, filter, sort]);

  const monthCells = useMemo(() => {
    const offset = (month.getDay() + 6) % 7;
    const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return Array.from({ length: offset + count }, (_, index) => index < offset ? null : new Date(month.getFullYear(), month.getMonth(), index - offset + 1));
  }, [month]);
  const today = todayIso();
  const upcomingItems = useMemo(() => {
    const entries = [
      ...wishlist.filter(game => game.releaseDateIso && game.releaseDateIso >= today).map(game => ({ id: `g-${game.id}`, title: game.title, date: game.releaseDateIso!, game })),
      ...events.filter(event => event.eventDate >= today).map(event => ({ id: `e-${event.id}`, title: event.title, date: event.eventDate, event })),
    ];
    return entries.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 9);
  }, [wishlist, events, today]);
  const tbaGames = wishlist.filter(game => !game.releaseDateIso);
  const weekdays = t("monthDays").split(",");
  const monthTitle = new Intl.DateTimeFormat(lang, { month: "long", year: "numeric" }).format(month);

  function countdown(date: string) {
    const days = Math.round((dateFromIso(date).getTime() - dateFromIso(today).getTime()) / 86400000);
    return days <= 0 ? t("todayLabel") : days === 1 ? t("tomorrowLabel") : t("inDays").replace("{days}", String(days));
  }

  return <section className="calendar-wishlist-view">
    <div className="cw-header">
      <div className="cw-heading"><div className="cw-heading-icon"><CalendarDays size={20}/></div><div><h1>{t("calendar")}</h1><p>{t("wishlist")} <span>{wishlist.length}</span></p></div></div>
      <div className="cw-header-actions">
        <div className="cw-tabs"><button data-gamepad-focusable="true" className={tab === "calendar" ? "active" : ""} onClick={() => setTab("calendar")}>{t("calendarTab")}</button><button data-gamepad-focusable="true" className={tab === "wishlist" ? "active" : ""} onClick={() => setTab("wishlist")}>{t("wishlistTab")} <span>{wishlist.length}</span></button></div>
        <button data-gamepad-focusable="true" className="cw-primary" onClick={() => { setTab("wishlist"); setAddOpen(true); }}><Plus size={15}/>{t("addToWishlist")}</button>
        <button data-gamepad-focusable="true" className="cw-secondary" onClick={() => void refreshPrices()} disabled={refreshing || wishlist.length === 0}><RefreshCw size={14} className={refreshing ? "cw-spin" : ""}/>{t("refreshPrices")}</button>
      </div>
    </div>

    {error && <div className="cw-error" role="alert">{error}<button data-gamepad-focusable="true" onClick={() => setError("")} aria-label={t("close")}><X size={14}/></button></div>}
    {loading ? <div className="cw-loading"><LoaderCircle className="cw-spin" size={20}/></div> : tab === "wishlist" ? <>
      <div className="cw-toolbar">
        <div className="cw-filters">{(["all", "sale", "upcoming", "released", "high"] as Filter[]).map(value => <button data-gamepad-focusable="true" key={value} className={filter === value ? "active" : ""} onClick={() => setFilter(value)}>{value === "all" ? t("all") : value === "sale" ? t("onSale") : value === "upcoming" ? t("upcoming") : value === "released" ? t("released") : t("highPriority")}</button>)}</div>
        <select data-gamepad-focusable="true" value={sort} onChange={event => setSort(event.target.value as Sort)} aria-label={t("sortBy")}><option value="release">{t("sortReleaseDate")}</option><option value="priority">{t("sortPriority")}</option><option value="discount">{t("sortDiscount")}</option><option value="price">{t("sortPrice")}</option><option value="added">{t("sortRecentlyAdded")}</option></select>
      </div>
      {visibleWishlist.length === 0 ? <div className="cw-empty"><div><CalendarDays size={28}/><h2>{t("noWishlist")}</h2><p>{t("addFirstWishlist")}</p><button className="cw-primary" data-gamepad-focusable="true" onClick={() => setAddOpen(true)}><Plus size={15}/>{t("addToWishlist")}</button></div></div> : <div className="cw-wishlist-grid">
        {visibleWishlist.map(game => <article className="cw-game-card flex flex-col h-full" key={game.id}>
          <button data-gamepad-focusable="true" className="cw-cover-button w-full aspect-[460/215] overflow-hidden bg-black/20" onClick={() => openGame(game)} aria-label={`${t("overview")}: ${game.title}`}>{game.coverPath || game.heroPath ? <img className="w-full h-full object-cover object-center block" src={assetUrl(game.coverPath || game.heroPath, game.updatedAt)} alt={game.title} loading="lazy" decoding="async"/> : <span className="cw-cover-fallback">{game.title.slice(0, 1)}</span>}</button>
          <div className="cw-game-info"><div className="cw-game-title-row"><button data-gamepad-focusable="true" className="cw-game-title" onClick={() => openGame(game)}>{game.title}</button>{game.discountPercent > 0 && <span className="cw-discount">-{game.discountPercent}%</span>}</div>
            <p className="cw-release">{game.releaseDateText || (game.comingSoon ? t("comingSoonTba") : t("noPrice"))}</p>
            <div className="cw-price-row">{game.initialPriceCents !== null && game.initialPriceCents > (game.priceCents ?? 0) && <del>{money(game.initialPriceCents, game.currency, lang)}</del>}<strong>{game.priceFormatted || (game.priceCents === 0 ? t("free") : money(game.priceCents, game.currency, lang) || t("noPrice"))}</strong></div>
            <div className="cw-badges">{game.targetPriceCents !== null && game.priceCents !== null && game.priceCents <= game.targetPriceCents && <span className="cw-target">{t("targetPriceReached")}</span>}{game.isInstalled && <span className="cw-installed">{t("inLibrary")}</span>}</div>
            <div className="cw-card-actions"><button data-gamepad-focusable="true" className={`cw-priority ${game.priority}`} onClick={() => { const next = game.priority === "high" ? "medium" : game.priority === "medium" ? "low" : "high"; void persistWishlistGame(game, next, game.targetPriceCents, game.notes, null).catch(reason => setError(String(reason))); }}>{game.priority === "high" ? t("high") : game.priority === "medium" ? t("medium") : t("low")}</button><button data-gamepad-focusable="true" onClick={() => openEditGame(game)}><Pencil size={13}/>{t("detailsEdit")}</button><button data-gamepad-focusable="true" onClick={() => void openSteam(game.steamAppId)}><ExternalLink size={13}/>{t("steam")}</button><button data-gamepad-focusable="true" className="cw-remove" onClick={() => void removeGame(game)}><Trash2 size={13}/>{confirmDelete === game.id ? t("confirmRemove") : t("remove")}</button></div>
          </div>
        </article>)}
      </div>}
    </> : <div className="cw-calendar-layout">
      <div className="cw-month-panel">
        <div className="cw-month-toolbar"><div className="cw-month-nav"><button data-gamepad-focusable="true" onClick={() => setMonth(current => new Date(current.getFullYear(), current.getMonth() - 1, 1))} aria-label={t("previousMonth")}><ChevronLeft size={17}/></button><h2>{monthTitle}</h2><button data-gamepad-focusable="true" onClick={() => setMonth(current => new Date(current.getFullYear(), current.getMonth() + 1, 1))} aria-label={t("nextMonth")}><ChevronRight size={17}/></button></div><div className="cw-month-actions"><button data-gamepad-focusable="true" onClick={() => setMonth(new Date())}>{t("todayButton")}</button><button data-gamepad-focusable="true" className="cw-primary" onClick={() => openEvent()}><Plus size={14}/>{t("addEvent")}</button></div></div>
        <div className="cw-calendar-grid">{weekdays.map(day => <div className="cw-weekday" key={day}>{day}</div>)}{monthCells.map((date, index) => {
          if (!date) return <div className="cw-day cw-day-empty" key={`empty-${index}`}/>;
          const iso = isoFromDate(date); const dayGames = wishlist.filter(game => game.releaseDateIso === iso); const dayEvents = events.filter(event => event.eventDate === iso);
          return <div className={`cw-day ${iso === today ? "today" : ""}`} key={iso} onClick={event => { if (!(event.target as HTMLElement).closest("button")) openEvent(iso); }}>
            <div className="cw-day-head"><span>{date.getDate()}</span><button data-gamepad-focusable="true" onClick={() => openEvent(iso)} aria-label={`${t("addEvent")} ${iso}`}><Plus size={12}/></button></div>
            <div className="cw-day-items">{dayGames.map(game => <button data-gamepad-focusable="true" key={`g-${game.id}`} className="cw-day-game" onClick={() => openGame(game)}>{game.coverPath || game.heroPath ? <img src={assetUrl(game.coverPath || game.heroPath)} alt="" loading="lazy" decoding="async"/> : <i>{game.title.slice(0, 1)}</i>}<span>{game.title}</span></button>)}{dayEvents.map(event => <button data-gamepad-focusable="true" key={`e-${event.id}`} className={`cw-day-event ${event.category}`} onClick={() => openEvent(iso, event)}><span/>{event.title}</button>)}</div>
          </div>;
        })}</div>
      </div>
      <aside className="cw-sidebar">
        <section className="cw-side-card"><div className="cw-side-title"><h2>{t("upcomingReleases")}</h2><Clock3 size={16}/></div>{upcomingItems.length ? <div className="cw-upcoming-list">{upcomingItems.map(item => <button data-gamepad-focusable="true" key={item.id} onClick={() => { if ("game" in item) openGame(item.game); else openEvent(item.event.eventDate, item.event); }}><span className="cw-upcoming-date">{new Intl.DateTimeFormat(lang, { day: "numeric", month: "short" }).format(dateFromIso(item.date))}</span><strong>{item.title}</strong><small>{countdown(item.date)}</small></button>)}</div> : <p className="cw-side-empty">{t("noEvents")}</p>}</section>
        <section className="cw-side-card"><div className="cw-side-title"><h2>{t("comingSoonTba")}</h2><Tag size={16}/></div>{tbaGames.length ? <div className="cw-tba-list">{tbaGames.map(game => <div key={game.id}><div><strong>{game.title}</strong><small>{game.releaseDateText || t("comingSoonTba")}</small></div><button data-gamepad-focusable="true" onClick={() => openGame(game, true)}>{t("setDate")}</button></div>)}</div> : <p className="cw-side-empty">{t("noWishlist")}</p>}</section>
      </aside>
    </div>}

    {addOpen && <div className="cw-overlay" onMouseDown={event => { if (event.target === event.currentTarget) setAddOpen(false); }}><div className="cw-modal cw-search-modal"><div className="cw-modal-head"><div><h2>{t("addToWishlist")}</h2><p>{t("searchSteam")}</p></div><button data-gamepad-focusable="true" onClick={() => setAddOpen(false)} aria-label={t("close")}><X size={18}/></button></div><label className="cw-search-input"><Search size={17}/><input autoFocus data-gamepad-focusable="true" value={query} onChange={event => setQuery(event.target.value)} placeholder={t("searchPlaceholder")}/>{searching && <LoaderCircle size={16} className="cw-spin"/>}</label><div className="cw-search-results">{results.map(result => <div className="cw-search-result" key={result.steamAppId}><img src={result.tinyImage} alt="" loading="lazy" decoding="async"/><div><strong>{result.name}</strong><small>{result.priceFormatted || t("noPrice")}{result.discountPercent > 0 ? ` · -${result.discountPercent}%` : ""}</small></div>{result.alreadyAdded ? <span className="cw-added"><Check size={13}/>{t("added")}</span> : <button data-gamepad-focusable="true" disabled={addingId === result.steamAppId} onClick={() => void addGame(result.steamAppId)}>{addingId === result.steamAppId ? <LoaderCircle size={14} className="cw-spin"/> : <Plus size={14}/>} {t("add")}</button>}</div>)}{!searching && query.trim() && results.length === 0 && <p className="cw-side-empty">{t("noGamesForFilter")}</p>}</div></div></div>}

    {detailGame && <Suspense fallback={null}><WishlistGameDetailView game={detailGame} details={fullDetails} loading={detailsLoading} onBack={() => { setDetailGame(null); setTab(detailOrigin); }} onEdit={() => openEditGame(detailGame)} onRemove={() => void removeGameConfirmed(detailGame)} onOpenInstalled={() => onOpenInstalled?.(detailGame.steamAppId)} onUpdated={applyWishlistUpdate}/></Suspense>}

    <AnimatePresence onExitComplete={() => setSelectedGame(null)}>
      {selectedGame && isEditOpen && <motion.div key="edit-backdrop" className="cw-overlay" onMouseDown={event => { if (event.target === event.currentTarget) closeEditGame(); }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18, ease: "easeOut" }}>
        <motion.div key="edit-modal" className="cw-modal cw-detail-modal" initial={{ opacity: 0, scale: 0.96, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, y: 10 }} transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}>
          <div className="cw-modal-head"><div><h2>{selectedGame.title}</h2><p>{t("steamAppId")} {selectedGame.steamAppId}</p></div><button data-gamepad-focusable="true" disabled={savingGame} onClick={closeEditGame} aria-label={t("close")}><X size={18}/></button></div><div className="cw-detail-content"><div className="cw-detail-cover"><img className="cw-edit-cover" src={assetUrl(selectedGame.coverPath || selectedGame.heroPath || "")} alt={selectedGame.title} decoding="async"/></div><div className="cw-detail-fields"><p className="cw-detail-price">{selectedGame.priceFormatted || money(selectedGame.priceCents, selectedGame.currency, lang) || t("noPrice")}{selectedGame.discountPercent > 0 && <span>-{selectedGame.discountPercent}%</span>}</p><p className="cw-detail-description">{editDescription || t("noDescription")}</p><div className="cw-genres">{selectedGame.genres.map(genre => <span key={genre}>{genre}</span>)}</div><label>{t("priorityLabel")}<div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 7, width: "100%" }}>{(["high", "medium", "low"] as const).map(value => <button type="button" data-gamepad-focusable="true" key={value} className={priorityDraft === value ? "cw-primary" : "cw-secondary"} style={{ borderRadius: 999, minWidth: 0, minHeight: 34, flex: 1 }} aria-pressed={priorityDraft === value} onClick={() => setPriorityDraft(value)}>{t(value)}</button>)}</div></label><label>{t("targetPrice")}<input data-gamepad-focusable="true" inputMode="decimal" value={targetDraft} onChange={event => setTargetDraft(event.target.value)} placeholder="0.00"/></label><label>{t("releaseDate")}<input data-gamepad-focusable="true" type="date" value={dateDraft} onChange={event => setDateDraft(event.target.value)}/></label><label>{t("notes")}<textarea data-gamepad-focusable="true" value={notesDraft} onChange={event => setNotesDraft(event.target.value)} rows={3}/></label><div className="cw-modal-actions"><button data-gamepad-focusable="true" className="cw-secondary" onClick={() => void openSteam(selectedGame.steamAppId)}><ExternalLink size={14}/>{t("steam")}</button><button data-gamepad-focusable="true" className="cw-primary" disabled={savingGame} onClick={() => void saveGame()}>{savingGame ? <LoaderCircle size={14} className="cw-spin"/> : <Check size={14}/>} {t("saveChanges")}</button></div></div></div>
        </motion.div>
      </motion.div>}
    </AnimatePresence>

    {eventOpen && <div className="cw-overlay" onMouseDown={event => { if (event.target === event.currentTarget) setEventOpen(false); }}><form className="cw-modal cw-event-modal" onSubmit={event => { event.preventDefault(); void saveEvent(); }}><div className="cw-modal-head"><div><h2>{editingEvent ? t("editEvent") : t("createEvent")}</h2><p>{eventDraft.eventDate}</p></div><button type="button" data-gamepad-focusable="true" onClick={() => setEventOpen(false)} aria-label={t("close")}><X size={18}/></button></div><label>{t("eventTitle")}<input required data-gamepad-focusable="true" value={eventDraft.title} onChange={event => setEventDraft(current => ({ ...current, title: event.target.value }))}/></label><label>{t("releaseDate")}<input required type="date" data-gamepad-focusable="true" value={eventDraft.eventDate} onChange={event => setEventDraft(current => ({ ...current, eventDate: event.target.value }))}/></label><label>{t("category")}<select data-gamepad-focusable="true" value={eventDraft.category} onChange={event => setEventDraft(current => ({ ...current, category: event.target.value }))}><option value="event">{t("event")}</option><option value="release">{t("released")}</option><option value="dlc">{t("dlc")}</option><option value="steam-sale">{t("steamSale")}</option><option value="live-event">{t("liveEvent")}</option><option value="reminder">{t("reminder")}</option></select></label><label>{t("url")}<input data-gamepad-focusable="true" type="url" value={eventDraft.url} onChange={event => setEventDraft(current => ({ ...current, url: event.target.value }))}/></label><label>{t("notes")}<textarea data-gamepad-focusable="true" rows={3} value={eventDraft.notes} onChange={event => setEventDraft(current => ({ ...current, notes: event.target.value }))}/></label><div className="cw-modal-actions">{editingEvent?.url && <button type="button" data-gamepad-focusable="true" className="cw-secondary" onClick={() => void invoke("open_external_url", { url: editingEvent.url })}><ExternalLink size={14}/>{t("url")}</button>}{editingEvent && <button type="button" data-gamepad-focusable="true" className="cw-danger" onClick={() => void deleteEvent(editingEvent.id)}><Trash2 size={14}/>{t("delete")}</button>}<button type="button" data-gamepad-focusable="true" className="cw-secondary" onClick={() => setEventOpen(false)}>{t("cancel")}</button><button data-gamepad-focusable="true" className="cw-primary" disabled={savingEvent}>{savingEvent ? <LoaderCircle size={14} className="cw-spin"/> : <Check size={14}/>} {t("saveChanges")}</button></div></form></div>}
  </section>;
}
