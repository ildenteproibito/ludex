# Changelog

Le modifiche principali di Ludex. Il formato segue Keep a Changelog e le versioni usano SemVer.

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
