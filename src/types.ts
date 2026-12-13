export type Game = {
  id: number;
  title: string;
  platform: string;
  executable: string;
  launchKind: string;
  launchArgs: string;
  coverPath: string | null;
  customCover: boolean;
  iconPath: string | null;
  heroPath: string | null;
  logoPath: string | null;
  heroGallery: string[];
  screenshots: string[];
  sourceId: string;
  updatedAt: string;
  launches: number;
  sessionCount: number;
  playtimeMinutes: number;
  lastPlayed: string | null;
  favorite: boolean;
  description: string | null;
  requirementsMin: RequirementSpec[];
  requirementsRec: RequirementSpec[];
  trailers: Trailer[];
  news: GameNews[];
  genres: string[];
  features: string[];
  developer: string | null;
  publisher: string | null;
  releaseDate: string | null;
  supportsItalian: boolean;
  reviewSummary: ReviewSummary | null;
  diskSizeBytes: number | null;
  installPath: string | null;
  completionStatus: CompletionStatus;
  personalNotes: string;
  isPinnedHero: boolean;
  hltbMain: number | null;
  hltbExtra: number | null;
  hltbCompletionist: number | null;
  collectionIds: number[];
};

export type RequirementSpec = { label: string; value: string };
export type GameRequirements = { minimum: RequirementSpec[]; recommended: RequirementSpec[] };
export type Trailer = { name: string; thumbnail: string; videoUrl: string; isHls: boolean };
export type GameNews = { title: string; url: string; date: number; contents: string };
export type ReviewSummary = { reviewScoreDesc: string; totalPositive: number; totalReviews: number; positivePercent: number };
export type SteamDetails = { requirements: GameRequirements; trailers: Trailer[]; news: GameNews[]; genres: string[]; features: string[]; developer: string | null; publisher: string | null; releaseDate: string | null; supportsItalian: boolean; reviewSummary: ReviewSummary | null };
export type CompletionStatus = "da_iniziare" | "in_corso" | "completato" | "100_percento" | "in_pausa";
export type GameCollection = { id: number; name: string; gameCount: number };

export type View = "home" | "game" | "library" | "calendar" | "settings" | "epic";

export type SteamSearchResult = { steamAppId: number; name: string; tinyImage: string; priceFormatted: string | null; discountPercent: number; alreadyAdded: boolean };
export type WishlistGame = {
  id: number; steamAppId: number; title: string; coverPath: string | null; heroPath: string | null;
  shortDescription: string | null; genres: string[]; releaseDateText: string | null; releaseDateIso: string | null;
  comingSoon: boolean; priceCents: number | null; initialPriceCents: number | null; discountPercent: number;
  priceFormatted: string | null; currency: string; priority: "high" | "medium" | "low"; targetPriceCents: number | null;
  notes: string; addedAt: number; updatedAt: number; isInstalled: boolean;
};
export type CalendarEvent = { id: number; title: string; eventDate: string; category: string; url: string; notes: string; createdAt: number };

export type Settings = {
  theme: "pure-black" | "lime" | "crimson-obsidian" | "emerald-abyss" | "amethyst-dusk" | "arctic-light";
  minimize_on_launch: string;
  close_to_tray: string;
  scan_folders: string;
  accent: "theme" | "lime" | "crimson" | "emerald" | "violet" | "white";
  density: "comfortable" | "compact";
  background: "solid" | "gradient";
  library_sort: "az" | "recent" | "playtime" | "status";
  library_filter: string;
  cover_size: "small" | "medium" | "large";
  show_unplayed: string;
  confirm_launch: string;
};
