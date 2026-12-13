import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AnimatePresence, motion } from "framer-motion";
import { Check, FolderOpen, ImagePlus, Pencil, Trash2, X } from "lucide-react";
import type { Game } from "../types";
import { useLanguage } from "../context/LanguageContext";

type Collection = { id: number; name: string; gameCount: number };
type Props = { game: Game | null; onClose: () => void; onUpdated: (game: Game) => void; onRemoved: (id: number) => void; onNotice: (message: string) => void };

export default function GameEditModal({ game, onClose, onUpdated, onRemoved, onNotice }: Props) {
  const { t } = useLanguage();
  const [title, setTitle] = useState(game?.title ?? "");
  const [exePath, setExePath] = useState(game?.executable ?? "");
  const [launchArgs, setLaunchArgs] = useState(game?.launchArgs ?? "");
  const [pinned, setPinned] = useState(Boolean(game?.isPinnedHero));
  const [collections, setCollections] = useState<Collection[]>([]);
  const [selectedCollections, setSelectedCollections] = useState<number[]>(game?.collectionIds ?? []);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!game) return;
    void invoke<Collection[]>("get_collections").then(setCollections).catch(error => onNotice(String(error)));
    setTitle(game.title);
    setExePath(game.executable);
    setLaunchArgs(game.launchArgs ?? "");
    setPinned(Boolean(game.isPinnedHero));
    setSelectedCollections(game.collectionIds ?? []);
  }, [game?.id]);

  if (!game) return null;
  const activeGame = game;

  async function browseExecutable() {
    try { const path = await invoke<string | null>("pick_executable_file"); if (path) setExePath(path); }
    catch (error) { onNotice(String(error)); }
  }

  async function changeAsset(assetType: "cover" | "hero" | "logo") {
    try {
      const sourcePath = await invoke<string | null>("pick_image_file");
      if (!sourcePath) return;
      const updated = await invoke<Game>("set_game_custom_asset", { gameId: activeGame.id, assetType, sourcePath });
      onUpdated(updated);
      onNotice(t("assetUpdated"));
    } catch (error) { onNotice(String(error)); }
  }

  async function save() {
    setSaving(true);
    try {
      const updated = await invoke<Game>("update_game_details", { gameId: activeGame.id, title, exePath, launchArgs, isPinnedHero: pinned });
      const rows = await invoke<Game[]>("set_game_collections", { gameId: activeGame.id, collectionIds: selectedCollections });
      onUpdated(rows.find(item => item.id === activeGame.id) ?? { ...updated, collectionIds: selectedCollections });
      onClose();
    } catch (error) { onNotice(String(error)); }
    finally { setSaving(false); }
  }

  async function remove() {
    if (!confirmDelete) { setConfirmDelete(true); return; }
    try { await invoke("delete_game", { gameId: activeGame.id }); onRemoved(activeGame.id); onClose(); }
    catch (error) { onNotice(String(error)); }
  }

  return <AnimatePresence><motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <motion.section className="game-edit-modal glass-panel" initial={{ opacity: 0, y: 18, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .98 }}>
      <header className="modal-title"><div><span className="section-kicker"><Pencil size={12}/>{t("edit")}</span><h2>{activeGame.title}</h2></div><button type="button" className="modal-close" onClick={onClose} aria-label={t("close")}><X size={18}/></button></header>
      <div className="game-edit-fields">
        <label>{t("title")}<input value={title} onChange={event => setTitle(event.target.value)} /></label>
        <label>{t("executableFile")}<div className="browse-field"><input value={exePath} onChange={event => setExePath(event.target.value)} /><button type="button" className="secondary-button" onClick={() => void browseExecutable()}><FolderOpen size={14}/>{t("browse")}</button></div></label>
        <label>{t("launchArguments")}<input value={launchArgs} onChange={event => setLaunchArgs(event.target.value)} placeholder="-dx11 -novid" /></label>
      </div>
      <label className="pin-option"><input type="checkbox" checked={pinned} onChange={event => setPinned(event.target.checked)}/><span><strong>{t("pinToHome")}</strong><small>{t("pinToHomeDescription")}</small></span></label>
      <section className="edit-assets"><h3>{t("customArtwork")}</h3><div className="edit-asset-actions">
        <button type="button" onClick={() => void changeAsset("cover")}><ImagePlus size={15}/>{t("changeCover")}</button>
        <button type="button" onClick={() => void changeAsset("hero")}><ImagePlus size={15}/>{t("changeBackground")}</button>
        <button type="button" onClick={() => void changeAsset("logo")}><ImagePlus size={15}/>{t("changeLogo")}</button>
      </div></section>
      <section className="edit-collections"><h3>{t("collections")}</h3>{collections.length ? <div className="collection-pills">{collections.map(item => <button key={item.id} type="button" className={selectedCollections.includes(item.id) ? "active" : ""} onClick={() => setSelectedCollections(ids => ids.includes(item.id) ? ids.filter(id => id !== item.id) : [...ids, item.id])}>{item.name}</button>)}</div> : <p>{t("noCollections")}</p>}</section>
      <footer className="game-edit-footer"><button type="button" className={`remove-game-button ${confirmDelete ? "confirm" : ""}`} onClick={() => void remove()}><Trash2 size={14}/>{confirmDelete ? t("confirmRemove") : t("removeFromLibrary")}</button><div><button type="button" className="secondary-button" onClick={onClose}>{t("cancel")}</button><button type="button" className="play-button" disabled={saving || !title.trim() || !exePath.trim()} onClick={() => void save()}>{saving ? t("saving") : <><Check size={14}/>{t("saveChanges")}</>}</button></div></footer>
    </motion.section>
  </motion.div></AnimatePresence>;
}
