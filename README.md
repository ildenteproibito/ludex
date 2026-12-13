# Ludex

Launcher desktop Windows basato su Tauri 2, backend Rust/SQLite e interfaccia React + TypeScript. La UI è frameless e usa un linguaggio visivo scuro, con dock flottante, hero panoramica, dettagli e libreria a copertine verticali.

## Struttura

```text
ludex/
├─ src/                         # Frontend React + scanner condiviso
│  ├─ components/               # FloatingDock, HeroView, DetailsSection, LibraryGrid
│  ├─ lib/assets.ts             # URL sicuri per artwork locali tramite convertFileSrc
│  ├─ App.tsx
│  ├─ index.css
│  ├─ main.tsx
│  ├─ types.ts
│  └─ discovery.rs              # Rilevamento locale Steam, Epic e Riot
├─ src-tauri/
│  ├─ capabilities/default.json
│  ├─ src/{db,lib,main,models,steamgriddb}.rs
│  ├─ Cargo.toml
│  └─ tauri.conf.json
├─ package.json
├─ vite.config.ts
└─ index.html
```

## Requisiti

- Node.js 20.19+ o 22.12+
- Rust stable e target MSVC per Windows
- Microsoft C++ Build Tools e WebView2 Runtime

## Inizializzazione da zero

Questa repository è già stata inizializzata e contiene il progetto migrato. Per creare un nuovo progetto equivalente in una cartella separata:

```powershell
npm create tauri-app@latest
# Selezionare TypeScript / JavaScript, npm, React e TypeScript
cd nome-progetto
npm install
npm install framer-motion lucide-react
npm install -D tailwindcss @tailwindcss/vite
npm install @tauri-apps/plugin-opener
```

## Avvio e build

Dalla directory principale del progetto:

```powershell
npm install
npm run tauri dev
npm run tauri build
```

La build di produzione genera l'eseguibile nativo in `src-tauri/target/release/ludex.exe` e i pacchetti NSIS/MSI in `src-tauri/target/release/bundle/`. Le copie da distribuire finiscono in `release/`.

## Database e compatibilità

Il database continua a essere `library.sqlite3` nella directory dati locale di Windows già usata dalla versione Rust precedente (`ProjectDirs::from("com", "GameLibrary", "GameLauncher")`). Le migrazioni sono additive: `favorite`, `description` e `hero_gallery` vengono aggiunte senza eliminare o ricreare i record esistenti. Se il database è vuoto vengono inseriti sette record dimostrativi; questi record hanno `launch_kind = demo` e non tentano di avviare processi inesistenti.

Il comando `scan_pc` riutilizza lo scanner locale già presente per Steam, Epic Games e Riot e avvia la sincronizzazione artwork. Copertine, hero e screenshot vengono salvati in `data_dir()/artwork/`, accanto a `library.sqlite3`, così database e file condividono la stessa directory persistente. I percorsi locali sono convertiti dal frontend con `convertFileSrc`; i riferimenti a immagini mancanti vengono nascosti nella UI senza cancellarli dal database. La sincronizzazione manuale è disponibile nelle Impostazioni. Xbox resta selezionabile come piattaforma per gli inserimenti manuali, ma non viene dichiarata una discovery automatica non implementata.

## Comandi Tauri

- `get_games`: carica la libreria completa.
- `launch_game`: avvia il target salvato e registra la sessione.
- `toggle_favorite`: aggiorna il preferito.
- `update_hero_image`: modifica il percorso dell'immagine hero.
- `scan_pc`: importa i giochi trovati dallo scanner locale.
- `sync_steamgriddb_artwork`: scarica gli artwork mancanti da SteamGridDB.
- `add_game`: aggiunge un eseguibile locale alla libreria.

La finestra usa `decorations: false`; i controlli nativi minimizza/massimizza/chiudi sono integrati nella dock. L'eseguibile Windows di release usa `windows_subsystem = "windows"` per non aprire una console.

## Licenza

GPL-3.0-only.
