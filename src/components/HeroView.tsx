import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown, ExternalLink, FolderOpen, Heart, Pencil, Play } from "lucide-react";
import type { Game } from "../types";
import { assetUrl } from "../lib/assets";
import { useLanguage, type LocalizedGameMetadata } from "../context/LanguageContext";

type Props = { game: Game | null; onPlay: (id: number) => void; onFavorite: (id: number) => void; onEdit: () => void; onDetails: () => void };

export default function HeroView({ game, onPlay, onFavorite, onEdit, onDetails }: Props) {
  const { t, lang } = useLanguage();
  const [logoFailed, setLogoFailed] = useState(false);
  const [localizedMeta, setLocalizedMeta] = useState<LocalizedGameMetadata | null>(null);
  const [localizedMetaKey, setLocalizedMetaKey] = useState<string | null>(null);
  const [localizedLoading, setLocalizedLoading] = useState(false);
  useEffect(() => setLogoFailed(false), [game?.id, game?.logoPath]);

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
      .then(metadata => { if (!cancelled) { setLocalizedMeta(metadata); setLocalizedMetaKey(`${game.id}:${lang}`); } })
      .catch(error => { if (!cancelled && import.meta.env.DEV) console.error("Metadati localizzati non disponibili:", error); })
      .finally(() => { if (!cancelled) setLocalizedLoading(false); });
    return () => { cancelled = true; };
  }, [game?.id, lang]);

  async function openFolder() {
    if (!game) return;
    try { await invoke("open_install_folder", { gameId: game.id }); }
    catch (error) { if (import.meta.env.DEV) console.error("Impossibile aprire la cartella del gioco:", error); }
  }

  async function openUrl(url: string) {
    try { await invoke("open_external_url", { url }); }
    catch (error) { if (import.meta.env.DEV) console.error("Impossibile aprire il collegamento:", error); }
  }

  const steamAppId = game?.sourceId.startsWith("steam:") ? game.sourceId.slice(6) : null;
  const wikiUrl = game ? `https://www.pcgamingwiki.com/w/index.php?search=${encodeURIComponent(game.title)}` : "";
  const hasCurrentLocalizedMeta = !!game && localizedMetaKey === `${game.id}:${lang}`;
  const currentLocalizedMeta = hasCurrentLocalizedMeta ? localizedMeta : null;
  const localizedDescription = game?.sourceId.startsWith("steam:")
    ? currentLocalizedMeta?.description
    : game?.description;
  const localizedReview = game?.sourceId.startsWith("steam:")
    ? currentLocalizedMeta?.reviewSummary
    : game?.reviewSummary;

  return <section className="hero-shell">
    <AnimatePresence mode="wait">
      {(game?.heroPath || game?.coverPath) && <motion.img key={game.id} className="hero-image w-full h-full object-cover" src={assetUrl(game.heroPath || game.coverPath, game.updatedAt)} alt="" onError={() => { if (import.meta.env.DEV) console.error("Immagine Hero non disponibile."); }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .45 }} />}
    </AnimatePresence>
    <div className="hero-vignette" />
    <div className="hero-content">
      <motion.div key={game?.id ?? "empty"} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .4 }}>
        <div className="hero-meta"><span>{game?.platform ?? "PC"}</span><i /> <span>{game?.launches ? `${game.launches} ${t("sessions")}` : t("readyToPlay")}</span></div>
        {game?.logoPath && !logoFailed ? <img className="game-official-logo" src={assetUrl(game.logoPath, game.updatedAt)} alt={game.title} onError={() => setLogoFailed(true)}/> : <h1>{game?.title ?? t("noGameSelected")}</h1>}
        {localizedReview && <div className="hero-review-summary">{localizedReview.reviewScoreDesc} <span>•</span> {Math.round(localizedReview.positivePercent)}% positive</div>}
        {game?.sourceId.startsWith("steam:") && localizedLoading ? <p className="hero-description" style={{ opacity: .45, transition: "opacity 180ms ease" }}><span className="inline-block h-3 w-3/4 animate-pulse rounded bg-white/15" aria-label={t("loadingSteam")}/></p> : localizedDescription && <p className="hero-description" style={{ opacity: localizedLoading ? .45 : 1, transition: "opacity 180ms ease" }}>{localizedDescription}</p>}
        <div className="hero-actions">
          <button className="play-button" disabled={!game || game.launchKind === "demo"} onClick={() => game && onPlay(game.id)}><Play size={16} fill="currentColor"/> {t("playNow")}</button>
          {game && <button className={`favorite-button ${game.favorite ? "is-favorite" : ""}`} onClick={() => onFavorite(game.id)} aria-label={game.favorite ? t("removeFavorite") : t("addFavorite")}><Heart size={17} fill={game.favorite ? "currentColor" : "none"}/></button>}
          {game && <button className="hero-quick-action" onClick={() => void openFolder()}><FolderOpen size={15}/> {t("folder")}</button>}
          {game && <button className="hero-quick-action" onClick={onEdit}><Pencil size={14}/>{t("edit")}</button>}
          {steamAppId && <button className="hero-quick-action" onClick={() => void openUrl(`https://store.steampowered.com/app/${steamAppId}`)}><ExternalLink size={14}/> Steam</button>}
          {game && <button className="hero-quick-action" onClick={() => void openUrl(wikiUrl)}><ExternalLink size={14}/> PCGamingWiki</button>}
          <button className="details-link" onClick={onDetails}>{t("overview")} <ArrowDown size={14}/></button>
        </div>
      </motion.div>
    </div>
  </section>;
}
