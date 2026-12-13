import { useState } from "react";
import { Heart, Play, Plus, RefreshCw, Shuffle, X } from "lucide-react";
import type { Game, GameCollection } from "../types";
import GameCoverImage from "./GameCoverImage";
import { useLanguage } from "../context/LanguageContext";

const filters = ["all", "Steam", "Epic", "GOG", "Xbox", "Custom"];
type Props = {
  games: Game[]; selectedId: number | null; filter: string; syncing: boolean;
  collections: GameCollection[]; collectionFilter: number | null; sortMode: string;
  onFilter: (filter: string) => void; onCollectionFilter: (id: number | null) => void;
  onCreateCollection: (name: string) => void; onDeleteCollection: (id: number) => void;
  onSort: (mode: string) => void; onRandom: () => void;
  onSelect: (id: number) => void; onPlay: (id: number) => void; onFavorite: (id: number) => void; onSync: () => void;
};

export default function LibraryGrid({ games, selectedId, filter, syncing, collections, collectionFilter, sortMode, onFilter, onCollectionFilter, onCreateCollection, onDeleteCollection, onSort, onRandom, onSelect, onPlay, onFavorite, onSync }: Props) {
  const { t } = useLanguage();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  function submitCollection() {
    const clean = name.trim();
    if (!clean) return;
    onCreateCollection(clean);
    setName("");
    setCreating(false);
  }
  return <section className="library-section" id="library">
    <div className="section-heading library-heading">
      <div><h2>{t("library")} <span className="title-count">{games.length.toString().padStart(2, "0")}</span></h2></div>
      <div className="library-heading-actions">
        <button className="random-game-button" onClick={onRandom} disabled={!games.length}><Shuffle size={14}/>{t("randomGame")}</button>
        <button className="sync-artwork-button" onClick={onSync} disabled={syncing}><RefreshCw size={14} className={syncing ? "sync-spin" : ""}/>{syncing ? t("updating") : t("updateCovers")}</button>
      </div>
    </div>
    <div className="library-controls">
      <div className="filter-row">{filters.map(item => <button data-gamepad-focusable="true" key={item} className={`filter-pill ${filter === item ? "active" : ""}`} onClick={() => onFilter(item)}>{item === "all" ? t("all") : item === "Custom" ? t("custom") : item}</button>)}</div>
      <label className="library-sort"><span>{t("sortBy")}</span><select data-gamepad-focusable="true" value={sortMode} onChange={event => onSort(event.target.value)}><option value="az">{t("sortAZ")}</option><option value="recent">{t("sortRecentlyPlayed")}</option><option value="playtime">{t("sortPlaytime")}</option><option value="status">{t("sortStatus")}</option></select></label>
    </div>
    <div className="collection-row">
      <button data-gamepad-focusable="true" className={`collection-pill ${collectionFilter === null ? "active" : ""}`} onClick={() => onCollectionFilter(null)}>{t("allCollections")}</button>
      {collections.map(item => <span className="collection-pill-wrap" key={item.id}><button data-gamepad-focusable="true" className={`collection-pill ${collectionFilter === item.id ? "active" : ""}`} onClick={() => onCollectionFilter(item.id)}>{item.name}</button><button className="collection-delete" onClick={() => onDeleteCollection(item.id)} aria-label={`${t("deleteCollection")}: ${item.name}`}><X size={11}/></button></span>)}
      {creating ? <form className="collection-create-form" onSubmit={event => { event.preventDefault(); submitCollection(); }}><input autoFocus value={name} onChange={event => setName(event.target.value)} placeholder={t("collectionName")} maxLength={48}/><button type="submit" disabled={!name.trim()}><Plus size={13}/></button><button type="button" onClick={() => { setCreating(false); setName(""); }}><X size={13}/></button></form> : <button data-gamepad-focusable="true" className="collection-add" onClick={() => setCreating(true)}><Plus size={13}/>{t("newCollection")}</button>}
    </div>
    {games.length === 0 ? <div className="empty-library">{t("noGamesForFilter")}</div> : <div className="game-grid">
      {games.map(game => <article key={game.id} className={`game-card ${selectedId === game.id ? "chosen" : ""}`}>
        <button data-gamepad-focusable="true" className="cover-button" onClick={() => onSelect(game.id)} aria-label={`${t("openDetails")} ${game.title}`}>
          {game.coverPath ? <GameCoverImage path={game.coverPath} updatedAt={game.updatedAt} title={game.title} className="absolute inset-0"/> : <div className="cover-fallback">{game.title.slice(0, 1)}</div>}
          <span className="cover-shade"/><span className="cover-platform">{game.platform}</span>
          {game.favorite && <span className="cover-favorite"><Heart size={12} fill="currentColor"/></span>}
          <span className="cover-hover"><Play size={18} fill="currentColor"/></span>
        </button>
        <div className="game-card-info"><button data-gamepad-focusable="true" onClick={() => onSelect(game.id)}>{game.title}</button><button data-gamepad-focusable="true" className="card-favorite" onClick={() => onFavorite(game.id)} aria-label={t("favorites")}><Heart size={14} fill={game.favorite ? "currentColor" : "none"}/></button></div>
        <span className="game-card-sub">{game.playtimeMinutes > 0 ? `${Math.floor(game.playtimeMinutes / 60)}h ${game.playtimeMinutes % 60}m` : game.launches ? `${game.launches} ${t("sessions")}` : t("notLaunchedYet")}</span>
        {game.launchKind !== "demo" && <button data-gamepad-focusable="true" className="card-play" onClick={() => onPlay(game.id)}>{t("launch")} <Play size={10} fill="currentColor"/></button>}
      </article>)}
    </div>}
  </section>;
}
