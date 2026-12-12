import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

export type Lang = 'en' | 'it' | 'es' | 'fr'

export const languages: Array<{ code: Lang; name: string; short: string }> = [
  { code: 'en', name: 'English', short: 'EN' },
  { code: 'it', name: 'Italiano', short: 'IT' },
  { code: 'es', name: 'Español', short: 'ES' },
  { code: 'fr', name: 'Français', short: 'FR' },
]

const en = {
  library: 'Library',
  screens: 'Screens',
  features: 'Features',
  openSource: 'Open source',
  search: 'Search',
  heroBadge: 'Open source · MIT',
  heroTitleA: 'Every game.',
  heroTitleB: 'One launcher.',
  heroLead: 'Ludex puts your Steam, Epic, GOG and Xbox games on one dark shelf — with full game pages, a release calendar and a friends bar.',
  heroScreens: 'Explore the screens',
  heroLibrary: 'See the library',
  heroMeta: 'Desktop app · Open source · One library for four stores',
  chipStores: '4 store filters',
  chipLibrary: 'One library',
  chipJump: 'quick jump',
  footerTitleA: 'Every game.',
  footerTitleB: 'One shelf.',
  footerLead: 'One launcher for Steam, Epic, GOG and Xbox. The project is open source and the website is part of it.',
  footerLibrary: 'See the library',
  footerSource: 'Source',
  footerTagline: 'A quieter way to find your next game.',
  footerProduct: 'Product',
  footerProject: 'Project',
  footerClone: 'Clone',
  footerCopy: 'Click to copy the command',
  footerCopied: 'Command copied',
  footerTop: 'Back to top',
  footerLegal: 'Game names and cover art belong to their owners. Not affiliated with Valve, Epic Games, CD Projekt or Microsoft.',
} as const

export type LangKey = keyof typeof en

const dict: Record<Lang, Record<LangKey, string>> = {
  en,
  it: {
    library: 'Libreria', screens: 'Schermate', features: 'Funzioni', openSource: 'Open source', search: 'Cerca',
    heroBadge: 'Open source · MIT', heroTitleA: 'Ogni gioco.', heroTitleB: 'Un solo launcher.',
    heroLead: 'Ludex mette i giochi Steam, Epic, GOG e Xbox su un unico scaffale scuro, con schede complete, calendario delle uscite e barra amici.',
    heroScreens: 'Guarda le schermate', heroLibrary: 'Vedi la libreria', heroMeta: 'App desktop · Open source · Una libreria per quattro store',
    chipStores: '4 filtri store', chipLibrary: 'Una libreria', chipJump: 'salto rapido',
    footerTitleA: 'Ogni gioco.', footerTitleB: 'Un solo scaffale.',
    footerLead: 'Un launcher per Steam, Epic, GOG e Xbox. Il progetto è open source e il sito fa parte di esso.',
    footerLibrary: 'Vedi la libreria', footerSource: 'Sorgente', footerTagline: 'Un modo più tranquillo per trovare il prossimo gioco.',
    footerProduct: 'Prodotto', footerProject: 'Progetto', footerClone: 'Clona', footerCopy: 'Clicca per copiare il comando', footerCopied: 'Comando copiato',
    footerTop: 'Torna su', footerLegal: 'Nomi dei giochi e copertine appartengono ai rispettivi proprietari. Nessun legame con Valve, Epic Games, CD Projekt o Microsoft.',
  },
  es: {
    library: 'Biblioteca', screens: 'Pantallas', features: 'Funciones', openSource: 'Código abierto', search: 'Buscar',
    heroBadge: 'Código abierto · MIT', heroTitleA: 'Todos los juegos.', heroTitleB: 'Un solo launcher.',
    heroLead: 'Ludex reúne tus juegos de Steam, Epic, GOG y Xbox en un solo estante oscuro, con páginas completas, calendario de lanzamientos y barra de amigos.',
    heroScreens: 'Ver las pantallas', heroLibrary: 'Ver la biblioteca', heroMeta: 'App de escritorio · Código abierto · Una biblioteca para cuatro tiendas',
    chipStores: '4 filtros de tienda', chipLibrary: 'Una biblioteca', chipJump: 'salto rápido',
    footerTitleA: 'Todos los juegos.', footerTitleB: 'Un solo estante.',
    footerLead: 'Un launcher para Steam, Epic, GOG y Xbox. El proyecto es de código abierto y el sitio forma parte de él.',
    footerLibrary: 'Ver la biblioteca', footerSource: 'Código', footerTagline: 'Una forma más tranquila de encontrar tu próximo juego.',
    footerProduct: 'Producto', footerProject: 'Proyecto', footerClone: 'Clonar', footerCopy: 'Haz clic para copiar el comando', footerCopied: 'Comando copiado',
    footerTop: 'Volver arriba', footerLegal: 'Los nombres y las carátulas pertenecen a sus dueños. Sin relación con Valve, Epic Games, CD Projekt ni Microsoft.',
  },
  fr: {
    library: 'Bibliothèque', screens: 'Écrans', features: 'Fonctions', openSource: 'Open source', search: 'Rechercher',
    heroBadge: 'Open source · MIT', heroTitleA: 'Tous les jeux.', heroTitleB: 'Un seul launcher.',
    heroLead: 'Ludex réunit vos jeux Steam, Epic, GOG et Xbox sur une seule étagère sombre, avec des pages complètes, un calendrier des sorties et une barre d’amis.',
    heroScreens: 'Voir les écrans', heroLibrary: 'Voir la bibliothèque', heroMeta: 'App de bureau · Open source · Une bibliothèque pour quatre boutiques',
    chipStores: '4 filtres de boutique', chipLibrary: 'Une bibliothèque', chipJump: 'saut rapide',
    footerTitleA: 'Tous les jeux.', footerTitleB: 'Une seule étagère.',
    footerLead: 'Un launcher pour Steam, Epic, GOG et Xbox. Le projet est open source et le site en fait partie.',
    footerLibrary: 'Voir la bibliothèque', footerSource: 'Source', footerTagline: 'Une façon plus calme de trouver votre prochain jeu.',
    footerProduct: 'Produit', footerProject: 'Projet', footerClone: 'Cloner', footerCopy: 'Cliquez pour copier la commande', footerCopied: 'Commande copiée',
    footerTop: 'Retour en haut', footerLegal: 'Les noms et les jaquettes appartiennent à leurs propriétaires. Aucun lien avec Valve, Epic Games, CD Projekt ou Microsoft.',
  },
}

const STORAGE_KEY = 'ludex_site_lang'
const Ctx = createContext<{ lang: Lang; setLang: (lang: Lang) => void; t: (key: LangKey) => string } | null>(null)

function readLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved === 'it' || saved === 'es' || saved === 'fr' ? saved : 'en'
  } catch {
    return 'en'
  }
}

export function SiteLangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(readLang)
  const setLang = useCallback((next: Lang) => {
    setLangState(next)
    try { localStorage.setItem(STORAGE_KEY, next) } catch { /* Storage can be blocked. */ }
  }, [])
  useEffect(() => { document.documentElement.lang = lang }, [lang])
  const t = useCallback((key: LangKey) => dict[lang][key] ?? dict.en[key], [lang])
  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useSiteLang() {
  const context = useContext(Ctx)
  if (!context) throw new Error('useSiteLang must be used inside SiteLangProvider')
  return context
}
