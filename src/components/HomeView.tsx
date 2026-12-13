import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { motion } from "framer-motion";
import { ArrowUpRight, Play } from "lucide-react";
import type { Game } from "../types";
import { assetUrl } from "../lib/assets";
import GameCoverImage from "./GameCoverImage";
import { useLanguage, type LocalizedGameMetadata } from "../context/LanguageContext";

type Props = { games: Game[]; onSelect: (id: number) => void; onPlay: (id: number) => void };

function Rail({ title, games, onSelect }: { title: string; games: Game[]; onSelect: (id: number) => void }) {
  if (!games.length) return null;
  return <section className="home-rail"><div className="home-rail-heading"><h2>{title}</h2><span>{games.length}</span></div><div className="home-rail-track">{games.map(game => <motion.button key={game.id} className="home-poster" whileHover={{ y: -5 }} onClick={() => onSelect(game.id)}>
    {game.coverPath ? <GameCoverImage path={game.coverPath} updatedAt={game.updatedAt} title={game.title} className="home-poster-cover"/> : <span className="poster-fallback">{game.title.slice(0, 1)}</span>}
    <span className="home-poster-title">{game.title}</span>
  </motion.button>)}</div></section>;
}

export default function HomeView({ games, onSelect, onPlay }: Props) {
  const { t, lang } = useLanguage();
  const [featuredMetadata, setFeaturedMetadata] = useState<LocalizedGameMetadata | null>(null);
  const [featuredMetadataKey, setFeaturedMetadataKey] = useState<string | null>(null);
  const [featuredMetadataLoading, setFeaturedMetadataLoading] = useState(false);
  const featured = useMemo(() => games.find(game => game.isPinnedHero) ?? [...games].sort((a, b) => (b.lastPlayed ?? "").localeCompare(a.lastPlayed ?? "") || Number(b.favorite) - Number(a.favorite))[0], [games]);
  const recent = useMemo(() => games.filter(g => g.playtimeMinutes > 0 || Boolean(g.lastPlayed)).sort((a, b) => (b.lastPlayed ?? "").localeCompare(a.lastPlayed ?? "")), [games]);
  const favorites = useMemo(() => games.filter(g => g.favorite), [games]);
  const newest = useMemo(() => [...games].sort((a, b) => b.id - a.id), [games]);

  useEffect(() => {
    let cancelled = false;
    if (!featured?.sourceId.startsWith("steam:")) {
      setFeaturedMetadata(null);
      setFeaturedMetadataKey(null);
      setFeaturedMetadataLoading(false);
      return () => { cancelled = true; };
    }
    setFeaturedMetadata(null);
    setFeaturedMetadataKey(null);
    setFeaturedMetadataLoading(true);
    invoke<LocalizedGameMetadata>("get_game_localized_metadata", { gameId: featured.id, lang })
      .then(metadata => { if (!cancelled) { setFeaturedMetadata(metadata); setFeaturedMetadataKey(`${featured.id}:${lang}`); } })
      .catch(error => { if (!cancelled && import.meta.env.DEV) console.error("Descrizione localizzata del gioco in evidenza non disponibile:", error); })
      .finally(() => { if (!cancelled) setFeaturedMetadataLoading(false); });
    return () => { cancelled = true; };
  }, [featured?.id, lang]);

  const featuredDescription = featured?.sourceId.startsWith("steam:")
    ? featuredMetadataKey === `${featured.id}:${lang}` ? featuredMetadata?.description : null
    : featured?.description;
  return <div className="home-view space-y-6">
    {featured && <section className="home-feature" style={{ backgroundImage: "linear-gradient(90deg,rgba(0,0,0,.92),rgba(0,0,0,.45) 55%,rgba(0,0,0,.15)),linear-gradient(0deg,#000,transparent 55%)" }}>
      {featured.heroPath && <img className="absolute inset-0 w-full h-full object-cover" src={assetUrl(featured.heroPath, featured.updatedAt)} alt="" onError={() => { if (import.meta.env.DEV) console.error("Immagine Hero non disponibile."); }} />}
      <div className="home-feature-content"><span className="home-feature-platform">{featured.platform}</span><h1>{featured.title}</h1><p style={{ opacity: featuredMetadataLoading ? .45 : 1, transition: "opacity 180ms ease" }}>{featuredMetadataLoading ? <span className="inline-block h-3 w-3/4 animate-pulse rounded bg-white/15" aria-label={t("loadingSteam")}/> : featuredDescription || t("noDescription")}</p><div className="home-feature-actions"><button className="play-button" onClick={() => onPlay(featured.id)} disabled={featured.launchKind === "demo"}><Play size={15} fill="currentColor"/> {t("playNow")}</button><button className="home-open-button" onClick={() => onSelect(featured.id)}>{t("openDetails")} <ArrowUpRight size={15}/></button></div></div>
    </section>}
    {!featured && <div className="home-empty"><h1>{t("yourLibrary")}</h1><p>{t("scanOrAdd")}</p></div>}
    <div className="home-rails !mt-0">
      <Rail title={t("continuePlaying")} games={recent} onSelect={onSelect}/>
      <Rail title={t("favorites")} games={favorites} onSelect={onSelect}/>
      <Rail title={t("recentlyAdded")} games={newest} onSelect={onSelect}/>
    </div>
  </div>;
}
