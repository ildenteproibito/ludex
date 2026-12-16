import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { emit } from "@tauri-apps/api/event";
import type { GameNews, RequirementSpec, ReviewSummary } from "../types";

export type Language = "en" | "it" | "es" | "fr";

export type LocalizedGameMetadata = {
  description: string | null;
  releaseDate: string | null;
  genres: string[];
  categories: string[];
  requirementsMin: RequirementSpec[];
  requirementsRec: RequirementSpec[];
  supportsLang: boolean;
  reviewSummary: ReviewSummary | null;
  news: GameNews[];
  trailers: import("../types").Trailer[];
  updatedAt: number;
};

const english = {
  home: "Home", library: "Library", games: "games", custom: "Custom", search: "Search", scanPc: "Scan PC", addGame: "Add game", settings: "Settings", settingsSubtitle: "Configure your launcher", back: "Back",
  language: "Language", selectLanguage: "Select language", close: "Close", minimize: "Minimize", maximize: "Maximize",
  eventLive: "LIVE EVENT", youtube4k: "YOUTUBE 4K60", tonight: "Tonight at", today: "Today at", tomorrow: "Tomorrow at",
  liveNow: "LIVE NOW", hours: "HRS", minutes: "MIN", seconds: "SEC", remainingTime: "Time remaining", watchYoutube: "Watch on YouTube",
  officialStream: "Official 4K 60fps stream", venue: "Peacock Theater, Los Angeles", playNow: "Play now", openDetails: "Open details",
  continuePlaying: "Continue playing", favorites: "Favorites", recentlyAdded: "Recently added", noDescription: "No description available",
  yourLibrary: "Your library", scanOrAdd: "Scan your PC or add a game to get started.", readyToPlay: "Ready to play", play: "Play",
  removeFavorite: "Remove from favorites", addFavorite: "Add to favorites", folder: "Folder", overview: "Overview", noGameSelected: "No game selected", noGamesInLibrary: "There are no games in the library.", reviews: "reviews",
  mediaGallery: "Media gallery", noMedia: "No media available.", activeBackground: "Active background", setAsBackground: "Set as background",
  officialVideo: "Official video", platform: "Platform", playtime: "Playtime", diskSpace: "Disk space", lastPlayed: "Last played",
  neverPlayed: "Never played", sessions: "sessions", installFolder: "Executable path", unavailable: "Unavailable", officialDetails: "Official details",
  developer: "Developer", publisher: "Publisher", releaseDate: "Release date", italianLanguage: "English language", supported: "Supported",
  notSupported: "Not supported", loadingSteam: "Loading official Steam data", retryDetails: "Retry loading official details",
  systemRequirements: "System requirements", requirementType: "Requirement type", minimum: "Minimum", recommended: "Recommended",
  requirementsUnavailable: "Official requirements are unavailable for this title.", retryRequirements: "Retry loading requirements",
  newsUpdates: "News and updates", status: "Status", personalNotes: "Personal notes", saved: "Saved", unsaved: "Unsaved",
  noOfficialAnnouncements: "No official announcements yet", epicStore: "Epic Store", epicBack: "Back", epicForward: "Forward", epicReload: "Reload", epicFreeGames: "Free Games", epicOpenBrowser: "Open in browser",
  start: "Not started", inProgress: "In progress", completed: "Completed", hundredPercent: "100%", paused: "Paused",
  trailer: "Trailer", playTrailer: "Play", openScreenshot: "Open screenshot", previousItem: "Previous item", nextItem: "Next item",
  all: "All", refresh: "Refresh", updating: "UPDATING...", updateCovers: "UPDATE ARTWORK", noGamesForFilter: "No games match these filters.",
  launch: "LAUNCH", notLaunchedYet: "Not launched yet", selectFolder: "Select scan folder", appearance: "Appearance", interfaceTheme: "Interface theme",
  pureBlack: "Pure Black", lime: "Lime", crimsonObsidian: "Crimson Obsidian", emeraldAbyss: "Emerald Abyss", amethystDusk: "Amethyst Dusk", arcticLight: "Arctic Light", scanFolders: "Scan folders", scanFoldersDescription: "Folders included in the local scan",
  noCustomFolders: "No custom folders.", addFolder: "Add folder", scanNow: "Scan now", artworkSteamGrid: "Artwork and SteamGridDB",
  artworkConnected: "Artwork service connected", downloadMissing: "Download missing covers and screenshots", clearArtworkCache: "Clear artwork cache",
  gamesUpdated: "games updated", startupBehavior: "Startup behavior", startupDescription: "Actions when launching a game and when closing the app",
  minimizeOnLaunch: "Minimize when launching a game", minimizeDescription: "Hides the main window after starting the game process",
  closeToTray: "Close to system tray", closeToTrayDescription: "Hides the launcher in the Windows notification area",
  databaseMaintenance: "Database maintenance", databaseDescription: "Removes registered games and allows a new scan",
  confirmClearLibrary: "Confirm to clear the library.", confirmReset: "Confirm reset", cancel: "Cancel", resetLibrary: "Reset library",
  remove: "Remove", databaseError: "Database error", scanFailed: "Scan failed", syncFailed: "Synchronization failed", saveFailed: "Setting could not be saved", scanCompleted: "Scan completed.", gameLaunched: "Game launched.", gameAdded: "Game added.", mediaUpdated: "Media updated.", libraryRebuilt: "Library rebuilt.",
  cacheCleared: "Artwork cache cleared.", operationInProgress: "OPERATION IN PROGRESS", addGameTitle: "Add game", title: "Title", nameOfGame: "Game name",
  executableFile: "Executable file", add: "Add", selectScanFolder: "Select scan folder", allGames: "All games", sessionsLabel: "sessions",
  todayAt: "Today at", tomorrowAt: "Tomorrow at", tonightAt: "Tonight at", at: "at",
  edit: "Edit", browse: "Browse", launchArguments: "Launch arguments", pinToHome: "Pin to Home banner", pinToHomeDescription: "Feature this game in the main Home banner", customArtwork: "Custom artwork", changeCover: "Change cover", changeBackground: "Change background", changeLogo: "Change logo", collections: "Collections", noCollections: "No collections created yet", removeFromLibrary: "Remove from library", confirmRemove: "Click again to remove", saving: "Saving...", saveChanges: "Save changes", assetUpdated: "Artwork updated", sortBy: "Sort by", sortAZ: "A-Z", sortRecentlyPlayed: "Recently played", sortPlaytime: "Playtime", sortStatus: "Status", randomGame: "Random", allCollections: "All games", deleteCollection: "Delete collection", collectionName: "Collection name", newCollection: "New collection", collectionCreated: "Collection created", hltbTitle: "HowLongToBeat", hltbOpen: "Open HowLongToBeat", hltbDescription: "Estimated completion times, not your personal playtime.", hltbMain: "Main story", hltbExtra: "Main + extras", hltbCompletionist: "Completionist",
  calendar: "Calendar", wishlist: "Wishlist", addToWishlist: "Add to Wishlist", refreshPrices: "Refresh prices", calendarTab: "Calendar", wishlistTab: "Wishlist", searchSteam: "Search Steam", searchPlaceholder: "Game title, Steam URL or AppID", onSale: "On sale", upcoming: "Upcoming", released: "Released", highPriority: "High priority", priorityLabel: "Priority", sortReleaseDate: "Release date", sortPriority: "Priority", sortDiscount: "Discount", sortPrice: "Price", sortRecentlyAdded: "Recently added", noWishlist: "Your wishlist is empty", addFirstWishlist: "Search Steam and add your first game", added: "Added", free: "Free", targetPriceReached: "Target price reached", inLibrary: "In library", detailsEdit: "Details / Edit", steam: "Steam", openOnSteam: "Open on Steam", high: "High", medium: "Medium", low: "Low", description: "Description", genres: "Genres", targetPrice: "Target price", notes: "Personal notes", setDate: "Set date", comingSoonTba: "Coming soon / TBA", upcomingReleases: "Upcoming releases", todayLabel: "Today", tomorrowLabel: "Tomorrow", inDays: "In {days} days", previousMonth: "Previous month", nextMonth: "Next month", todayButton: "Today", addEvent: "Add event", eventTitle: "Event title", category: "Category", event: "Event", dlc: "DLC", steamSale: "Steam Sale", liveEvent: "Live Event", reminder: "Reminder", url: "Link URL", delete: "Delete", noEvents: "No events scheduled", createEvent: "Create event", editEvent: "Edit event", price: "Price", noPrice: "Price unavailable", monthDays: "Mon,Tue,Wed,Thu,Fri,Sat,Sun",
  steamAppId: "Steam AppID",
  invalidTargetPrice: "Invalid target price.",
  manual: "Manual",
  accentColor: "Accent color", density: "Density", comfortable: "Comfortable", compact: "Compact", backgroundLabel: "Background", solid: "Solid", gradient: "Gradient",
  libraryDefaults: "Library defaults", defaultSorting: "Default sorting", defaultFilter: "Default filter", coverSize: "Cover size", coverSmall: "Small", coverMedium: "Medium", coverLarge: "Large", showUnplayed: "Show unplayed label",
  confirmLaunch: "Confirm before launching", confirmLaunchDescription: "Asks before starting the game process", about: "About", version: "Version", replayTutorial: "Replay tutorial", checkUpdates: "Check for updates", checkingUpdate: "Checking...", importStores: "Import from stores", importStoresDescription: "Reads Steam, Epic and GOG on this PC", importNow: "Import now", importing: "Importing...", importFound: "found", importInLibrary: "in the library", upToDate: "Up to date", updateAvailable: "Update", installUpdate: "Install update", updateFailed: "Check failed", updatePopupTitle: "Update available", updatePopupDescription: "Ludex {version} is available. Update now or wait?", updateNow: "Update now", updateLater: "Wait",
} as const;

export type TranslationKey = keyof typeof english;
export type Translations = Record<TranslationKey, string>;

const translations: Record<Language, Partial<Translations>> = {
  en: english,
  it: {
    home: "Home", library: "Libreria", games: "giochi", custom: "Personalizzati", search: "Cerca", scanPc: "Scansiona PC", addGame: "Aggiungi gioco", settings: "Impostazioni", settingsSubtitle: "Configurazione del launcher", back: "Indietro",
    language: "Lingua", selectLanguage: "Seleziona lingua", close: "Chiudi", minimize: "Riduci a icona", maximize: "Ingrandisci",
    eventLive: "EVENTO LIVE", youtube4k: "YOUTUBE 4K60", tonight: "Stanotte alle", today: "Oggi alle", tomorrow: "Domani alle",
    liveNow: "IN DIRETTA ORA", hours: "ORE", minutes: "MIN", seconds: "SEC", remainingTime: "Tempo rimanente", watchYoutube: "Guarda su YouTube",
    officialStream: "Diretta ufficiale 4K 60fps", venue: "Peacock Theater, Los Angeles", playNow: "Gioca ora", openDetails: "Apri scheda",
    continuePlaying: "Continua a giocare", favorites: "Preferiti", recentlyAdded: "Aggiunti di recente", noDescription: "Nessuna descrizione disponibile",
    yourLibrary: "La tua libreria", scanOrAdd: "Scansiona il PC o aggiungi un gioco per iniziare.", readyToPlay: "Pronto per giocare", play: "Gioca",
    removeFavorite: "Rimuovi dai preferiti", addFavorite: "Aggiungi ai preferiti", folder: "Cartella", overview: "Panoramica", noGameSelected: "Nessun gioco selezionato", noGamesInLibrary: "Nessun gioco nella libreria.", reviews: "recensioni",
    mediaGallery: "Galleria media", noMedia: "Nessun contenuto multimediale disponibile.", activeBackground: "Sfondo attivo", setAsBackground: "Imposta come sfondo",
    officialVideo: "Video ufficiale", platform: "Piattaforma", playtime: "Tempo di gioco", diskSpace: "Spazio su disco", lastPlayed: "Ultima sessione",
    neverPlayed: "Mai avviato", sessions: "sessioni", installFolder: "Percorso eseguibile", unavailable: "Non disponibile", officialDetails: "Dettagli ufficiali",
    developer: "Sviluppatore", publisher: "Publisher", releaseDate: "Data di uscita", italianLanguage: "Lingua italiana", supported: "Supportata",
    notSupported: "Non supportata", loadingSteam: "Caricamento dati ufficiali Steam", retryDetails: "Recupera dettagli ufficiali",
    systemRequirements: "Requisiti di sistema", requirementType: "Tipo di requisiti", minimum: "Minimi", recommended: "Consigliati",
    requirementsUnavailable: "Requisiti ufficiali non disponibili per questo titolo.", retryRequirements: "Riprova il recupero dei requisiti",
    newsUpdates: "Notizie e aggiornamenti", status: "Stato", personalNotes: "Note personali", saved: "Salvato", unsaved: "Da salvare", noOfficialAnnouncements: "Nessun annuncio ufficiale disponibile", epicStore: "Epic Store", epicBack: "Indietro", epicForward: "Avanti", epicReload: "Ricarica", epicFreeGames: "Giochi gratis", epicOpenBrowser: "Apri nel browser",
    start: "Da iniziare", inProgress: "In corso", completed: "Completato", hundredPercent: "100%", paused: "In pausa",
    trailer: "Trailer", playTrailer: "Riproduci", openScreenshot: "Apri screenshot", previousItem: "Elemento precedente", nextItem: "Elemento successivo",
    all: "Tutti", refresh: "Aggiorna", updating: "AGGIORNAMENTO...", updateCovers: "AGGIORNA COPERTINE", noGamesForFilter: "Nessun gioco trovato con questi filtri.",
    launch: "AVVIA", notLaunchedYet: "Non ancora avviato", selectFolder: "Seleziona cartella di scansione", appearance: "Aspetto", interfaceTheme: "Tema dell'interfaccia",
    pureBlack: "Nero puro", lime: "Lime", crimsonObsidian: "Ossidiana cremisi", emeraldAbyss: "Abisso smeraldo", amethystDusk: "Crepuscolo ametista", arcticLight: "Artico chiaro", scanFolders: "Cartelle di scansione", scanFoldersDescription: "Le cartelle vengono incluse nella scansione locale",
    noCustomFolders: "Nessuna cartella personalizzata.", addFolder: "Aggiungi cartella", scanNow: "Scansiona ora", artworkSteamGrid: "Artwork e SteamGridDB",
    artworkConnected: "Servizio artwork collegato", downloadMissing: "Scarica copertine e screenshot mancanti", clearArtworkCache: "Svuota cache artwork",
    gamesUpdated: "giochi aggiornati", startupBehavior: "Comportamento avvio", startupDescription: "Azioni dopo l'avvio di un gioco e alla chiusura",
    minimizeOnLaunch: "Riduci a icona all'avvio di un gioco", minimizeDescription: "Nasconde la finestra principale dopo aver avviato il processo",
    closeToTray: "Chiudi nel vassoio di sistema", closeToTrayDescription: "Nasconde il launcher nell'area di notifica di Windows",
    databaseMaintenance: "Manutenzione database", databaseDescription: "Rimuove i giochi registrati e permette una nuova scansione",
    confirmClearLibrary: "Conferma per svuotare la libreria.", confirmReset: "Conferma ripristino", cancel: "Annulla", resetLibrary: "Ripristina libreria",
    remove: "Rimuovi", databaseError: "Errore database", scanFailed: "Scansione non riuscita", syncFailed: "Sincronizzazione non riuscita", saveFailed: "Impostazione non salvata", scanCompleted: "Scansione completata.", gameLaunched: "Gioco avviato.", gameAdded: "Gioco aggiunto.", mediaUpdated: "Media aggiornati.", libraryRebuilt: "Libreria ricostruita.",
    cacheCleared: "Cache artwork svuotata.", operationInProgress: "OPERAZIONE IN CORSO", addGameTitle: "Aggiungi gioco", title: "Titolo", nameOfGame: "Nome del gioco",
    executableFile: "File eseguibile", add: "Aggiungi", selectScanFolder: "Seleziona cartella di scansione", allGames: "Tutti i giochi", sessionsLabel: "sessioni",
    todayAt: "Oggi alle", tomorrowAt: "Domani alle", tonightAt: "Stanotte alle", at: "alle",
    edit: "Modifica", browse: "Sfoglia", launchArguments: "Parametri di avvio", pinToHome: "Fissa nel banner Home", pinToHomeDescription: "Mostra questo gioco nel banner principale", customArtwork: "Artwork personalizzati", changeCover: "Cambia copertina", changeBackground: "Cambia sfondo", changeLogo: "Cambia logo", collections: "Collezioni", noCollections: "Nessuna collezione creata", removeFromLibrary: "Rimuovi dalla libreria", confirmRemove: "Clicca di nuovo per rimuovere", saving: "Salvataggio...", saveChanges: "Salva modifiche", assetUpdated: "Artwork aggiornato", sortBy: "Ordina per", sortAZ: "A-Z", sortRecentlyPlayed: "Giocati di recente", sortPlaytime: "Tempo di gioco", sortStatus: "Stato", randomGame: "Casuale", allCollections: "Tutti i giochi", deleteCollection: "Elimina collezione", collectionName: "Nome collezione", newCollection: "Nuova collezione", collectionCreated: "Collezione creata", hltbTitle: "HowLongToBeat", hltbOpen: "Apri HowLongToBeat", hltbDescription: "Tempi stimati per completare il gioco, non le tue ore di gioco.",     hltbMain: "Storia principale", hltbExtra: "Storia + extra", hltbCompletionist: "Completista",
    accentColor: "Colore accento", density: "Densità", comfortable: "Comoda", compact: "Compatta", backgroundLabel: "Sfondo", solid: "Tinta unita", gradient: "Sfumatura",
    libraryDefaults: "Predefiniti libreria", defaultSorting: "Ordinamento predefinito", defaultFilter: "Filtro predefinito", coverSize: "Dimensione copertine", coverSmall: "Piccole", coverMedium: "Medie", coverLarge: "Grandi", showUnplayed: "Mostra etichetta non avviato",
    confirmLaunch: "Chiedi conferma prima di avviare", confirmLaunchDescription: "Chiede conferma prima di avviare il processo del gioco", about: "Info", version: "Versione", replayTutorial: "Rivedi tutorial", checkUpdates: "Controlla aggiornamenti", checkingUpdate: "Controllo...", importStores: "Importa dagli store", importStoresDescription: "Legge Steam, Epic e GOG su questo PC", importNow: "Importa ora", importing: "Importo...", importFound: "trovati", importInLibrary: "in libreria", upToDate: "Aggiornato", updateAvailable: "Aggiornamento", installUpdate: "Installa aggiornamento", updateFailed: "Controllo non riuscito", updatePopupTitle: "Aggiornamento disponibile", updatePopupDescription: "Ludex {version} è disponibile. Vuoi aggiornare ora o aspettare?", updateNow: "Aggiorna ora", updateLater: "Aspetta",
  },
  es: {
    home: "Inicio", library: "Biblioteca", games: "juegos", custom: "Personalizados", search: "Buscar", scanPc: "Analizar PC", addGame: "Añadir juego", settings: "Configuración", settingsSubtitle: "Configura el launcher", back: "Volver",
    language: "Idioma", selectLanguage: "Seleccionar idioma", close: "Cerrar", minimize: "Minimizar", maximize: "Maximizar",
    eventLive: "EVENTO EN DIRECTO", youtube4k: "YOUTUBE 4K60", tonight: "Esta noche a las", today: "Hoy a las", tomorrow: "Mañana a las",
    liveNow: "EN DIRECTO AHORA", hours: "HRS", minutes: "MIN", seconds: "SEG", remainingTime: "Tiempo restante", watchYoutube: "Ver en YouTube",
    officialStream: "Emisión oficial 4K 60fps", venue: "Peacock Theater, Los Ángeles", playNow: "Jugar ahora", openDetails: "Abrir detalles",
    continuePlaying: "Seguir jugando", favorites: "Favoritos", recentlyAdded: "Añadidos recientemente", noDescription: "Descripción no disponible",
    yourLibrary: "Tu biblioteca", scanOrAdd: "Analiza tu PC o añade un juego para empezar.", readyToPlay: "Listo para jugar", play: "Jugar",
    removeFavorite: "Quitar de favoritos", addFavorite: "Añadir a favoritos", folder: "Carpeta", overview: "Resumen", noGameSelected: "Ningún juego seleccionado", noGamesInLibrary: "No hay juegos en la biblioteca.", reviews: "reseñas",
    mediaGallery: "Galería multimedia", noMedia: "No hay contenido multimedia disponible.", activeBackground: "Fondo activo", setAsBackground: "Establecer como fondo",
    officialVideo: "Vídeo oficial", platform: "Plataforma", playtime: "Tiempo de juego", diskSpace: "Espacio en disco", lastPlayed: "Última partida",
    neverPlayed: "Nunca iniciado", sessions: "sesiones", installFolder: "Ruta del ejecutable", unavailable: "No disponible", officialDetails: "Detalles oficiales",
    developer: "Desarrollador", publisher: "Editor", releaseDate: "Fecha de lanzamiento", italianLanguage: "Idioma español", supported: "Compatible",
    notSupported: "No compatible", loadingSteam: "Cargando datos oficiales de Steam", retryDetails: "Volver a cargar detalles oficiales",
    systemRequirements: "Requisitos del sistema", requirementType: "Tipo de requisitos", minimum: "Mínimos", recommended: "Recomendados",
    requirementsUnavailable: "Los requisitos oficiales no están disponibles para este título.", retryRequirements: "Volver a cargar requisitos",
    newsUpdates: "Noticias y actualizaciones", status: "Estado", personalNotes: "Notas personales", saved: "Guardado", unsaved: "Sin guardar", noOfficialAnnouncements: "Aún no hay anuncios oficiales", epicStore: "Epic Store", epicBack: "Atrás", epicForward: "Adelante", epicReload: "Recargar", epicFreeGames: "Juegos gratis", epicOpenBrowser: "Abrir en el navegador",
    start: "Sin empezar", inProgress: "En curso", completed: "Completado", hundredPercent: "100%", paused: "En pausa",
    trailer: "Tráiler", playTrailer: "Reproducir", openScreenshot: "Abrir captura", previousItem: "Elemento anterior", nextItem: "Elemento siguiente",
    all: "Todos", refresh: "Actualizar", updating: "ACTUALIZANDO...", updateCovers: "ACTUALIZAR CARÁTULAS", noGamesForFilter: "No hay juegos que coincidan con estos filtros.",
    launch: "INICIAR", notLaunchedYet: "Todavía no iniciado", selectFolder: "Seleccionar carpeta de análisis", appearance: "Apariencia", interfaceTheme: "Tema de la interfaz",
    pureBlack: "Negro puro", lime: "Lime", crimsonObsidian: "Obsidiana carmesí", emeraldAbyss: "Abismo esmeralda", amethystDusk: "Atardecer amatista", arcticLight: "Luz ártica", scanFolders: "Carpetas de análisis", scanFoldersDescription: "Carpetas incluidas en el análisis local",
    noCustomFolders: "No hay carpetas personalizadas.", addFolder: "Añadir carpeta", scanNow: "Analizar ahora", artworkSteamGrid: "Carátulas y SteamGridDB",
    artworkConnected: "Servicio de carátulas conectado", downloadMissing: "Descargar carátulas y capturas que faltan", clearArtworkCache: "Vaciar caché de carátulas",
    gamesUpdated: "juegos actualizados", startupBehavior: "Comportamiento de inicio", startupDescription: "Acciones al iniciar un juego y al cerrar la aplicación",
    minimizeOnLaunch: "Minimizar al iniciar un juego", minimizeDescription: "Oculta la ventana principal al iniciar el proceso del juego",
    closeToTray: "Cerrar en la bandeja del sistema", closeToTrayDescription: "Oculta el launcher en el área de notificación de Windows",
    databaseMaintenance: "Mantenimiento de la base de datos", databaseDescription: "Elimina los juegos registrados y permite un nuevo análisis",
    confirmClearLibrary: "Confirma para vaciar la biblioteca.", confirmReset: "Confirmar restablecimiento", cancel: "Cancelar", resetLibrary: "Restablecer biblioteca",
    remove: "Eliminar", databaseError: "Error de base de datos", scanFailed: "Error al analizar", syncFailed: "Error de sincronización", saveFailed: "No se pudo guardar la configuración", scanCompleted: "Análisis completado.", gameLaunched: "Juego iniciado.", gameAdded: "Juego añadido.", mediaUpdated: "Contenido actualizado.", libraryRebuilt: "Biblioteca reconstruida.",
    cacheCleared: "Caché de carátulas vaciada.", operationInProgress: "OPERACIÓN EN CURSO", addGameTitle: "Añadir juego", title: "Título", nameOfGame: "Nombre del juego",
    executableFile: "Archivo ejecutable", add: "Añadir", selectScanFolder: "Seleccionar carpeta de análisis", allGames: "Todos los juegos", sessionsLabel: "sesiones",
    todayAt: "Hoy a las", tomorrowAt: "Mañana a las", tonightAt: "Esta noche a las", at: "a las",
    edit: "Editar", browse: "Examinar", launchArguments: "Argumentos de inicio", pinToHome: "Fijar en el banner de Inicio", pinToHomeDescription: "Mostrar este juego en el banner principal", customArtwork: "Carátulas personalizadas", changeCover: "Cambiar carátula", changeBackground: "Cambiar fondo", changeLogo: "Cambiar logotipo", collections: "Colecciones", noCollections: "Todavía no hay colecciones", removeFromLibrary: "Quitar de la biblioteca", confirmRemove: "Pulsa otra vez para quitar", saving: "Guardando...", saveChanges: "Guardar cambios", assetUpdated: "Carátula actualizada", sortBy: "Ordenar por", sortAZ: "A-Z", sortRecentlyPlayed: "Jugados recientemente", sortPlaytime: "Tiempo de juego", sortStatus: "Estado", randomGame: "Aleatorio", allCollections: "Todos los juegos", deleteCollection: "Eliminar colección", collectionName: "Nombre de la colección", newCollection: "Nueva colección", collectionCreated: "Colección creada", hltbTitle: "HowLongToBeat", hltbOpen: "Abrir HowLongToBeat", hltbDescription: "Tiempos estimados para completar el juego, no tus horas jugadas.", hltbMain: "Historia principal", hltbExtra: "Historia + extras", hltbCompletionist: "Completista",
    replayTutorial: "Repetir tutorial",
    updatePopupTitle: "Actualización disponible", updatePopupDescription: "Ludex {version} está disponible. ¿Actualizar ahora o esperar?", updateNow: "Actualizar ahora", updateLater: "Esperar",
  },
  fr: {
    home: "Accueil", library: "Bibliothèque", games: "jeux", custom: "Personnalisés", search: "Rechercher", scanPc: "Analyser le PC", addGame: "Ajouter un jeu", settings: "Paramètres", settingsSubtitle: "Configurer le launcher", back: "Retour",
    language: "Langue", selectLanguage: "Choisir la langue", close: "Fermer", minimize: "Réduire", maximize: "Agrandir",
    eventLive: "ÉVÉNEMENT EN DIRECT", youtube4k: "YOUTUBE 4K60", tonight: "Cette nuit à", today: "Aujourd'hui à", tomorrow: "Demain à",
    liveNow: "EN DIRECT", hours: "H", minutes: "MIN", seconds: "SEC", remainingTime: "Temps restant", watchYoutube: "Regarder sur YouTube",
    officialStream: "Diffusion officielle 4K 60fps", venue: "Peacock Theater, Los Angeles", playNow: "Jouer", openDetails: "Voir les détails",
    continuePlaying: "Continuer à jouer", favorites: "Favoris", recentlyAdded: "Ajouts récents", noDescription: "Aucune description disponible",
    yourLibrary: "Votre bibliothèque", scanOrAdd: "Analysez le PC ou ajoutez un jeu pour commencer.", readyToPlay: "Prêt à jouer", play: "Jouer",
    removeFavorite: "Retirer des favoris", addFavorite: "Ajouter aux favoris", folder: "Dossier", overview: "Présentation", noGameSelected: "Aucun jeu sélectionné", noGamesInLibrary: "La bibliothèque ne contient aucun jeu.", reviews: "avis",
    mediaGallery: "Galerie multimédia", noMedia: "Aucun contenu multimédia disponible.", activeBackground: "Arrière-plan actif", setAsBackground: "Définir comme arrière-plan",
    officialVideo: "Vidéo officielle", platform: "Plateforme", playtime: "Temps de jeu", diskSpace: "Espace disque", lastPlayed: "Dernière partie",
    neverPlayed: "Jamais lancé", sessions: "sessions", installFolder: "Chemin de l'exécutable", unavailable: "Indisponible", officialDetails: "Détails officiels",
    developer: "Développeur", publisher: "Éditeur", releaseDate: "Date de sortie", italianLanguage: "Langue française", supported: "Pris en charge",
    notSupported: "Non pris en charge", loadingSteam: "Chargement des données officielles Steam", retryDetails: "Recharger les détails officiels",
    systemRequirements: "Configuration requise", requirementType: "Type de configuration", minimum: "Minimum", recommended: "Recommandée",
    requirementsUnavailable: "La configuration officielle n'est pas disponible pour ce titre.", retryRequirements: "Réessayer de charger la configuration",
    newsUpdates: "Actualités et mises à jour", status: "Statut", personalNotes: "Notes personnelles", saved: "Enregistré", unsaved: "Non enregistré", noOfficialAnnouncements: "Aucune annonce officielle pour le moment", epicStore: "Epic Store", epicBack: "Retour", epicForward: "Avancer", epicReload: "Actualiser", epicFreeGames: "Jeux gratuits", epicOpenBrowser: "Ouvrir dans le navigateur",
    start: "À commencer", inProgress: "En cours", completed: "Terminé", hundredPercent: "100%", paused: "En pause",
    trailer: "Bande-annonce", playTrailer: "Lire", openScreenshot: "Ouvrir la capture", previousItem: "Élément précédent", nextItem: "Élément suivant",
    all: "Tous", refresh: "Actualiser", updating: "MISE À JOUR...", updateCovers: "ACTUALISER LES VISUELS", noGamesForFilter: "Aucun jeu ne correspond à ces filtres.",
    launch: "LANCER", notLaunchedYet: "Pas encore lancé", selectFolder: "Choisir le dossier à analyser", appearance: "Apparence", interfaceTheme: "Thème de l'interface",
    pureBlack: "Noir pur", lime: "Lime", crimsonObsidian: "Obsidienne cramoisie", emeraldAbyss: "Abîme émeraude", amethystDusk: "Crépuscule améthyste", arcticLight: "Lumière arctique", scanFolders: "Dossiers à analyser", scanFoldersDescription: "Dossiers inclus dans l'analyse locale",
    noCustomFolders: "Aucun dossier personnalisé.", addFolder: "Ajouter un dossier", scanNow: "Analyser maintenant", artworkSteamGrid: "Visuels et SteamGridDB",
    artworkConnected: "Service de visuels connecté", downloadMissing: "Télécharger les jaquettes et captures manquantes", clearArtworkCache: "Vider le cache des visuels",
    gamesUpdated: "jeux mis à jour", startupBehavior: "Comportement au démarrage", startupDescription: "Actions au lancement d'un jeu et à la fermeture de l'application",
    minimizeOnLaunch: "Réduire au lancement d'un jeu", minimizeDescription: "Masque la fenêtre principale après le démarrage du jeu",
    closeToTray: "Fermer dans la zone de notification", closeToTrayDescription: "Masque le launcher dans la zone de notification Windows",
    databaseMaintenance: "Maintenance de la base de données", databaseDescription: "Supprime les jeux enregistrés et permet une nouvelle analyse",
    confirmClearLibrary: "Confirmez pour vider la bibliothèque.", confirmReset: "Confirmer la réinitialisation", cancel: "Annuler", resetLibrary: "Réinitialiser la bibliothèque",
    remove: "Supprimer", databaseError: "Erreur de base de données", scanFailed: "Échec de l'analyse", syncFailed: "Échec de la synchronisation", saveFailed: "Paramètre non enregistré", scanCompleted: "Analyse terminée.", gameLaunched: "Jeu lancé.", gameAdded: "Jeu ajouté.", mediaUpdated: "Visuels mis à jour.", libraryRebuilt: "Bibliothèque reconstruite.",
    cacheCleared: "Cache des visuels vidé.", operationInProgress: "OPÉRATION EN COURS", addGameTitle: "Ajouter un jeu", title: "Titre", nameOfGame: "Nom du jeu",
    executableFile: "Fichier exécutable", add: "Ajouter", selectScanFolder: "Choisir le dossier à analyser", allGames: "Tous les jeux", sessionsLabel: "sessions",
    todayAt: "Aujourd'hui à", tomorrowAt: "Demain à", tonightAt: "Cette nuit à", at: "à",
    edit: "Modifier", browse: "Parcourir", launchArguments: "Arguments de lancement", pinToHome: "Épingler dans la bannière Accueil", pinToHomeDescription: "Afficher ce jeu dans la bannière principale", customArtwork: "Visuels personnalisés", changeCover: "Changer la jaquette", changeBackground: "Changer l'arrière-plan", changeLogo: "Changer le logo", collections: "Collections", noCollections: "Aucune collection créée", removeFromLibrary: "Retirer de la bibliothèque", confirmRemove: "Cliquer à nouveau pour retirer", saving: "Enregistrement...", saveChanges: "Enregistrer", assetUpdated: "Visuel mis à jour", sortBy: "Trier par", sortAZ: "A-Z", sortRecentlyPlayed: "Récemment joué", sortPlaytime: "Temps de jeu", sortStatus: "Statut", randomGame: "Aléatoire", allCollections: "Tous les jeux", deleteCollection: "Supprimer la collection", collectionName: "Nom de la collection", newCollection: "Nouvelle collection", collectionCreated: "Collection créée", hltbTitle: "HowLongToBeat", hltbOpen: "Ouvrir HowLongToBeat", hltbDescription: "Temps estimés pour terminer le jeu, pas votre temps de jeu personnel.", hltbMain: "Histoire principale", hltbExtra: "Histoire + extras", hltbCompletionist: "Complétion totale",
    replayTutorial: "Revoir le tutoriel",
    updatePopupTitle: "Mise à jour disponible", updatePopupDescription: "Ludex {version} est disponible. Mettre à jour maintenant ou attendre ?", updateNow: "Mettre à jour maintenant", updateLater: "Attendre",
  },
};

const calendarTranslations: Record<Language, Partial<Translations>> = {
  en: {
    calendar: "Calendar", wishlist: "Wishlist", addToWishlist: "Add to Wishlist", refreshPrices: "Refresh prices", calendarTab: "Calendar", wishlistTab: "Wishlist", searchSteam: "Search Steam", searchPlaceholder: "Game title, Steam URL or AppID", onSale: "On sale", upcoming: "Upcoming", released: "Released", highPriority: "High priority", priorityLabel: "Priority", openOnSteam: "Open on Steam", sortReleaseDate: "Release date", sortPriority: "Priority", sortDiscount: "Discount", sortPrice: "Price", sortRecentlyAdded: "Recently added", noWishlist: "Your wishlist is empty", addFirstWishlist: "Search Steam and add your first game", added: "Added", free: "Free", targetPriceReached: "Target price reached", inLibrary: "In library", detailsEdit: "Details / Edit", steam: "Steam", high: "High", medium: "Medium", low: "Low", description: "Description", genres: "Genres", targetPrice: "Target price", notes: "Personal notes", setDate: "Set date", comingSoonTba: "Coming soon / TBA", upcomingReleases: "Upcoming releases", todayLabel: "Today", tomorrowLabel: "Tomorrow", inDays: "In {days} days", previousMonth: "Previous month", nextMonth: "Next month", todayButton: "Today", addEvent: "Add event", eventTitle: "Event title", category: "Category", event: "Event", dlc: "DLC", steamSale: "Steam Sale", liveEvent: "Live Event", reminder: "Reminder", url: "Link URL", delete: "Delete", noEvents: "No events scheduled", createEvent: "Create event", editEvent: "Edit event", price: "Price", noPrice: "Price unavailable", monthDays: "Mon,Tue,Wed,Thu,Fri,Sat,Sun",
    steamAppId: "Steam AppID", invalidTargetPrice: "Invalid target price.", manual: "Manual",
  },
  it: {
    calendar: "Calendario", wishlist: "Wishlist", addToWishlist: "Aggiungi alla Wishlist", refreshPrices: "Aggiorna prezzi", calendarTab: "Calendario", wishlistTab: "Wishlist", searchSteam: "Cerca su Steam", searchPlaceholder: "Titolo, URL Steam o AppID", onSale: "In sconto", upcoming: "In arrivo", released: "Usciti", highPriority: "Priorità alta", priorityLabel: "Priorità", openOnSteam: "Apri su Steam", sortReleaseDate: "Data di uscita", sortPriority: "Priorità", sortDiscount: "Sconto", sortPrice: "Prezzo", sortRecentlyAdded: "Aggiunti di recente", noWishlist: "La wishlist è vuota", addFirstWishlist: "Cerca su Steam e aggiungi il primo gioco", added: "Aggiunto", free: "Gratis", targetPriceReached: "Prezzo obiettivo raggiunto", inLibrary: "In libreria", detailsEdit: "Dettagli / Modifica", steam: "Steam", high: "Alta", medium: "Media", low: "Bassa", description: "Descrizione", genres: "Generi", targetPrice: "Prezzo obiettivo", notes: "Note personali", setDate: "Imposta data", comingSoonTba: "Prossimamente / TBA", upcomingReleases: "Prossime uscite", todayLabel: "Oggi", tomorrowLabel: "Domani", inDays: "Tra {days} giorni", previousMonth: "Mese precedente", nextMonth: "Mese successivo", todayButton: "Oggi", addEvent: "Aggiungi evento", eventTitle: "Titolo evento", category: "Categoria", event: "Evento", dlc: "DLC", steamSale: "Saldi Steam", liveEvent: "Evento live", reminder: "Promemoria", url: "URL link", delete: "Elimina", noEvents: "Nessun evento programmato", createEvent: "Crea evento", editEvent: "Modifica evento", price: "Prezzo", noPrice: "Prezzo non disponibile", monthDays: "Lun,Mar,Mer,Gio,Ven,Sab,Dom",
    steamAppId: "Steam AppID", invalidTargetPrice: "Prezzo obiettivo non valido.", manual: "Manuale",
  },
  es: {
    calendar: "Calendario", wishlist: "Wishlist", addToWishlist: "Añadir a Wishlist", refreshPrices: "Actualizar precios", calendarTab: "Calendario", wishlistTab: "Wishlist", searchSteam: "Buscar en Steam", searchPlaceholder: "Título, URL de Steam o AppID", onSale: "En oferta", upcoming: "Próximamente", released: "Lanzados", highPriority: "Prioridad alta", priorityLabel: "Prioridad", openOnSteam: "Abrir en Steam", sortReleaseDate: "Fecha de lanzamiento", sortPriority: "Prioridad", sortDiscount: "Descuento", sortPrice: "Precio", sortRecentlyAdded: "Añadidos recientemente", noWishlist: "Tu wishlist está vacía", addFirstWishlist: "Busca en Steam y añade tu primer juego", added: "Añadido", free: "Gratis", targetPriceReached: "Precio objetivo alcanzado", inLibrary: "En biblioteca", detailsEdit: "Detalles / Editar", steam: "Steam", high: "Alta", medium: "Media", low: "Baja", description: "Descripción", genres: "Géneros", targetPrice: "Precio objetivo", notes: "Notas personales", setDate: "Establecer fecha", comingSoonTba: "Próximamente / TBA", upcomingReleases: "Próximos lanzamientos", todayLabel: "Hoy", tomorrowLabel: "Mañana", inDays: "En {days} días", previousMonth: "Mes anterior", nextMonth: "Mes siguiente", todayButton: "Hoy", addEvent: "Añadir evento", eventTitle: "Título del evento", category: "Categoría", event: "Evento", dlc: "DLC", steamSale: "Rebajas de Steam", liveEvent: "Evento en directo", reminder: "Recordatorio", url: "URL del enlace", delete: "Eliminar", noEvents: "No hay eventos programados", createEvent: "Crear evento", editEvent: "Editar evento", price: "Precio", noPrice: "Precio no disponible", monthDays: "Lun,Mar,Mié,Jue,Vie,Sáb,Dom",
    steamAppId: "Steam AppID", invalidTargetPrice: "Precio objetivo no válido.", manual: "Manual",
  },
  fr: {
    calendar: "Calendrier", wishlist: "Wishlist", addToWishlist: "Ajouter à la Wishlist", refreshPrices: "Actualiser les prix", calendarTab: "Calendrier", wishlistTab: "Wishlist", searchSteam: "Rechercher sur Steam", searchPlaceholder: "Titre, URL Steam ou AppID", onSale: "En promotion", upcoming: "À venir", released: "Sortis", highPriority: "Priorité élevée", priorityLabel: "Priorité", openOnSteam: "Ouvrir sur Steam", sortReleaseDate: "Date de sortie", sortPriority: "Priorité", sortDiscount: "Remise", sortPrice: "Prix", sortRecentlyAdded: "Ajoutés récemment", noWishlist: "Votre wishlist est vide", addFirstWishlist: "Recherchez sur Steam et ajoutez votre premier jeu", added: "Ajouté", free: "Gratuit", targetPriceReached: "Prix cible atteint", inLibrary: "Dans la bibliothèque", detailsEdit: "Détails / Modifier", steam: "Steam", high: "Élevée", medium: "Moyenne", low: "Basse", description: "Description", genres: "Genres", targetPrice: "Prix cible", notes: "Notes personnelles", setDate: "Définir la date", comingSoonTba: "Bientôt / TBA", upcomingReleases: "Prochaines sorties", todayLabel: "Aujourd'hui", tomorrowLabel: "Demain", inDays: "Dans {days} jours", previousMonth: "Mois précédent", nextMonth: "Mois suivant", todayButton: "Aujourd'hui", addEvent: "Ajouter un événement", eventTitle: "Titre de l'événement", category: "Catégorie", event: "Événement", dlc: "DLC", steamSale: "Soldes Steam", liveEvent: "Événement en direct", reminder: "Rappel", url: "URL du lien", delete: "Supprimer", noEvents: "Aucun événement prévu", createEvent: "Créer un événement", editEvent: "Modifier l'événement", price: "Prix", noPrice: "Prix indisponible", monthDays: "Lun,Mar,Mer,Jeu,Ven,Sam,Dim",
    steamAppId: "Steam AppID", invalidTargetPrice: "Prix cible invalide.", manual: "Manuel",
  },
};

const LANGUAGE_STORAGE_KEY = "launcher_lang";
const LanguageContext = createContext<{
  lang: Language;
  setLang: (language: Language) => void;
  t: (key: TranslationKey) => string;
} | null>(null);

function readInitialLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return saved === "it" || saved === "es" || saved === "fr" || saved === "en" ? saved : "en";
  } catch {
    return "en";
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(readInitialLanguage);
  const setLang = useCallback((language: Language) => {
    setLangState(language);
    let theme = "pure-black";
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
      const savedTheme = localStorage.getItem("launcher_theme");
      theme = savedTheme === "pure-black" || savedTheme === "crimson-obsidian" || savedTheme === "emerald-abyss" || savedTheme === "amethyst-dusk" || savedTheme === "arctic-light" ? savedTheme : "pure-black";
    } catch { /* Storage can be unavailable in restricted webviews. */ }
    void emit("sync-ui-prefs", { theme, lang: language });
  }, []);
  const t = useCallback((key: TranslationKey) => calendarTranslations[lang][key] ?? translations[lang][key] ?? english[key], [lang]);
  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguage must be used inside LanguageProvider");
  return context;
}

export const languageOptions: { code: Language; name: string }[] = [
  { code: "en", name: "English" },
  { code: "it", name: "Italiano" },
  { code: "es", name: "Español" },
  { code: "fr", name: "Français" },
];
