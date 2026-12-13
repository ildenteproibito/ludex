import type { Language } from "../context/LanguageContext";

export type TourStepText = { title: string; body: string };

export type TourText = {
  welcomeKicker: string;
  language: string;
  skip: string;
  back: string;
  next: string;
  start: string;
  finish: string;
  step: string;
  of: string;
  hint: string;
  steps: TourStepText[];
};

export const tourText: Record<Language, TourText> = {
  en: {
    welcomeKicker: "NEW HERE",
    language: "Choose your language",
    skip: "Skip tour",
    back: "Back",
    next: "Next",
    start: "Start the tour",
    finish: "Open my library",
    step: "Step",
    of: "of",
    hint: "Use the arrow keys to move. Press Esc to close.",
    steps: [
      { title: "Welcome to Ludex", body: "One home for every game on your PC. This quick tour shows you the important parts. It takes less than a minute." },
      { title: "Your command bar", body: "Recent games stay here, always one click away. Every tool you need lives in this bar at the top of the window." },
      { title: "Search as you type", body: "Type a name to filter the library. Search works together with filters, collections and sort order." },
      { title: "Scan your PC", body: "Ludex reads the games installed through Steam, Epic and GOG, then adds them with their covers and details." },
      { title: "Add any game", body: "Not in a store? Pick the executable file and Ludex adds it as a custom game, with custom artwork." },
      { title: "Your library", body: "Covers, filters, collections and playtime. Sort by name, recent play or hours, and mark your progress." },
      { title: "Make it yours", body: "Change the theme, accent, cover size, scan folders, startup behavior and updates, all from Settings." },
      { title: "You are ready", body: "That is all. Enjoy your library. You can replay this tour at any time from Settings, in the About section." },
    ],
  },
  it: {
    welcomeKicker: "NUOVO QUI",
    language: "Scegli la lingua",
    skip: "Salta il tutorial",
    back: "Indietro",
    next: "Avanti",
    start: "Inizia il tutorial",
    finish: "Apri la libreria",
    step: "Passo",
    of: "di",
    hint: "Usa le frecce per muoverti. Premi Esc per chiudere.",
    steps: [
      { title: "Benvenuto in Ludex", body: "Un solo posto per tutti i giochi del tuo PC. Questo tour veloce ti mostra le parti importanti. Dura meno di un minuto." },
      { title: "La tua barra dei comandi", body: "I giochi recenti restano qui, a un clic di distanza. Tutti gli strumenti che ti servono sono in questa barra, in alto." },
      { title: "Cerca mentre scrivi", body: "Scrivi un nome e filtra la libreria. La ricerca funziona insieme a filtri, collezioni e ordinamento." },
      { title: "Scansiona il PC", body: "Ludex legge i giochi installati con Steam, Epic e GOG, poi li aggiunge con copertine e dettagli." },
      { title: "Aggiungi qualsiasi gioco", body: "Non è in uno store? Scegli il file eseguibile e Ludex lo aggiunge come gioco personalizzato, con le tue immagini." },
      { title: "La tua libreria", body: "Copertine, filtri, collezioni e tempo di gioco. Ordina per nome, ultima partita o ore, e segna i progressi." },
      { title: "Rendilo tuo", body: "Cambia tema, colore, dimensione copertine, cartelle di scansione, avvio e aggiornamenti dalle Impostazioni." },
      { title: "Tutto pronto", body: "È tutto. Buon divertimento con la tua libreria. Puoi rivedere questo tutorial quando vuoi da Impostazioni, sezione Info." },
    ],
  },
  es: {
    welcomeKicker: "NUEVO POR AQUÍ",
    language: "Elige tu idioma",
    skip: "Saltar el tutorial",
    back: "Atrás",
    next: "Siguiente",
    start: "Empezar el tutorial",
    finish: "Abrir mi biblioteca",
    step: "Paso",
    of: "de",
    hint: "Usa las flechas para moverte. Pulsa Esc para cerrar.",
    steps: [
      { title: "Bienvenido a Ludex", body: "Un solo lugar para todos los juegos de tu PC. Este tutorial rápido te muestra lo importante. Dura menos de un minuto." },
      { title: "Tu barra de comandos", body: "Los juegos recientes están aquí, a un clic de distancia. Todas las herramientas están en esta barra superior." },
      { title: "Busca mientras escribes", body: "Escribe un nombre y filtra la biblioteca. La búsqueda funciona junto con filtros, colecciones y orden." },
      { title: "Analiza tu PC", body: "Ludex lee los juegos instalados con Steam, Epic y GOG, y los añade con carátulas y detalles." },
      { title: "Añade cualquier juego", body: "¿No está en una tienda? Elige el archivo ejecutable y Ludex lo añade como juego personalizado, con tus imágenes." },
      { title: "Tu biblioteca", body: "Carátulas, filtros, colecciones y tiempo de juego. Ordena por nombre, última partida u horas, y marca tu progreso." },
      { title: "Hazlo tuyo", body: "Cambia el tema, el color, el tamaño de las carátulas, las carpetas de análisis, el inicio y las actualizaciones." },
      { title: "Todo listo", body: "Eso es todo. Disfruta de tu biblioteca. Puedes repetir este tutorial cuando quieras desde Configuración, en Acerca de." },
    ],
  },
  fr: {
    welcomeKicker: "NOUVEAU ICI",
    language: "Choisissez votre langue",
    skip: "Passer le tutoriel",
    back: "Retour",
    next: "Suivant",
    start: "Commencer le tutoriel",
    finish: "Ouvrir ma bibliothèque",
    step: "Étape",
    of: "sur",
    hint: "Utilisez les flèches pour avancer. Appuyez sur Échap pour fermer.",
    steps: [
      { title: "Bienvenue dans Ludex", body: "Un seul endroit pour tous les jeux de votre PC. Ce tour rapide vous montre l'essentiel. Il dure moins d'une minute." },
      { title: "Votre barre de commandes", body: "Les jeux récents restent ici, à un clic. Tous les outils se trouvent dans cette barre en haut de la fenêtre." },
      { title: "Cherchez en tapant", body: "Tapez un nom pour filtrer la bibliothèque. La recherche fonctionne avec les filtres, les collections et le tri." },
      { title: "Analysez votre PC", body: "Ludex lit les jeux installés avec Steam, Epic et GOG, puis les ajoute avec jaquettes et détails." },
      { title: "Ajoutez n'importe quel jeu", body: "Pas dans un magasin ? Choisissez le fichier exécutable et Ludex l'ajoute comme jeu personnalisé, avec vos images." },
      { title: "Votre bibliothèque", body: "Jaquettes, filtres, collections et temps de jeu. Triez par nom, dernière partie ou heures, et suivez votre progression." },
      { title: "À votre image", body: "Changez le thème, la couleur, la taille des jaquettes, les dossiers d'analyse, le démarrage et les mises à jour." },
      { title: "Tout est prêt", body: "C'est tout. Profitez de votre bibliothèque. Vous pouvez revoir ce tutoriel depuis Paramètres, section À propos." },
    ],
  },
};
