# Changelog

Le modifiche principali di Ludex.

## [0.3.2] - 2026-12-16

[Scan] Skip installers, helpers, store clients and non-game Xbox entries during the PC scan
[Scan] Keep one main executable for each custom game folder and use readable game titles
[Artwork] Match SteamGridDB covers for executable names, CamelCase titles and edition suffixes
[Artwork] Fall back to a title search when a Steam AppID has no SteamGridDB mapping
[Steam] Skip software apps such as Wallpaper Engine during the scan
[GUI] Remove the lime outline from the app and setup icons (5909c55) by @ildenteproibito
[Update] Show an update popup at startup with update now or wait (a9b7605) by @ildenteproibito
[Update] Compare versions instead of strings (cf9dcc3) by @ildenteproibito
[Update] Download the setup and start it when it is missing (cf9dcc3) by @ildenteproibito
[Playtime] Keep one monitor for each running game (cf9dcc3) by @ildenteproibito
[Setup] Copy the setup into the install folder for local updates (cf9dcc3) by @ildenteproibito
[Setup] Read the setup version from the assembly (cf9dcc3) by @ildenteproibito
[Site] Use the Ludex block logo as favicon (cf9dcc3) by @ildenteproibito
[Site] Align the license to GPL-3.0 (cf9dcc3) by @ildenteproibito
[docs] Align the license to GPL-3.0 across app, setup and site (cf9dcc3) by @ildenteproibito
chore: bump version to 0.3.2 (cf9dcc3) by @ildenteproibito
[Full changelog: v0.3.1...v0.3.2](https://github.com/ildenteproibito/ludex/compare/v0.3.1...v0.3.2)

## [0.3.1] - 2026-12-14

### Corretto
- Il tempo di gioco ora si conta anche per i giochi che partono tramite lo store (Steam, Epic, GOG, Xbox) e non solo per gli eseguibili locali. Ludex cerca i processi del gioco nella sua cartella di installazione e chiude la sessione quando il gioco si chiude.
- Il tempo si salva ogni cinque minuti durante la sessione, quindi le ore si aggiornano anche senza chiudere il gioco.
- Se il gioco viene avviato con un eseguibile che poi lancia un altro processo, la sessione continua finché il processo resta aperto invece di fermarsi a zero minuti.

## [0.3.0] - 2026-12-13

### Aggiunto
- Import delle librerie installate da Steam, Epic e GOG in Impostazioni > Library, con deduplica per gioco.
- Controllo aggiornamenti in Impostazioni > About, con versione installata e versione disponibile.
- Ricerca aggiornamenti nel launcher tramite il manifest pubblico.
- Tutorial interattivo al primo avvio, tradotto in inglese, italiano, spagnolo e francese. Si riapre da Impostazioni > Info.

### Cambiato
- Nuovo setup: step in alto al posto della barra laterale, finestra con angoli squadrati, icona nella barra delle applicazioni.
- Il setup installa `unins.exe` nella cartella di Ludex e lo registra in App e funzionalità.
- Il setup scrive i metadati corretti: prodotto e società Ludex, versione 0.3.0.
- La pagina Download del sito mostra la dimensione reale del file di installazione.
- La disinstallazione attende la chiusura di Ludex e riprova: non resta più la cartella di installazione.

### Note
- Gli eseguibili non sono firmati: Windows mostrerà un avviso al primo avvio.
- Import Epic e GOG presente nel codice, provato solo con Steam su un PC reale.

## [0.2.0]

### Aggiunto
- Libreria locale con copertine, dettagli, preferiti e note.
- Dock flottante, hero panoramica e ricerca.
- Aggiornamento automatico dei dati della libreria.

## [0.1.0]

### Aggiunto
- Prima versione del launcher: scansione dei giochi installati e scheda di dettaglio.
