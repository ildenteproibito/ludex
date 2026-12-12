export type StoreName = 'Steam' | 'Epic' | 'GOG' | 'Xbox' | 'Custom'

export interface Game {
  id: string
  title: string
  store: StoreName
  cover: string
}

export const stores: Array<'All' | StoreName> = [
  'All',
  'Steam',
  'Epic',
  'GOG',
  'Xbox',
  'Custom',
]

export const games: Game[] = [
  { id: 'coloring-game-5', title: 'Coloring Game 5', store: 'Steam', cover: '/games/coloring-game-5.webp' },
  {
    id: 'final-fantasy-resonance',
    title: 'Final Fantasy Resonance',
    store: 'Steam',
    cover: '/games/final-fantasy-resonance.webp',
  },
  { id: 'geometry-dash', title: 'Geometry Dash', store: 'Steam', cover: '/games/geometry-dash.webp' },
  {
    id: 'gta-v-enhanced',
    title: 'Grand Theft Auto V Enhanced',
    store: 'Steam',
    cover: '/games/gta-v-enhanced.webp',
  },
  {
    id: 'neighbours',
    title: 'Neighbours: Suburban Warfare',
    store: 'Steam',
    cover: '/games/neighbours.webp',
  },
  { id: 'potato-please', title: 'Potato Please', store: 'Steam', cover: '/games/potato-please.webp' },
  {
    id: 'professor-layton',
    title: 'Professor Layton and the New World of Steam',
    store: 'Steam',
    cover: '/games/professor-layton.webp',
  },
  {
    id: 'wallpaper-engine',
    title: 'Wallpaper Engine',
    store: 'Steam',
    cover: '/games/wallpaper-engine.webp',
  },
]
