export type MediaType = "movie" | "tv";

export function mediaKey(item: { mediaType?: MediaType; tmdbId: number }): string {
  return `${item.mediaType ?? "movie"}:${item.tmdbId}`;
}

export interface TmdbSearchMovie {
  tmdbId: number;
  mediaType?: MediaType;
  isDocumentary?: boolean;
  title: string;
  originalTitle: string;
  releaseYear: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  overview: string;
  tmdbRating: number | null;
  voteCount: number;
}

export interface MovieRatings {
  imdbRating: string | null;
  rtScore: string | null;
  metacriticScore: string | null;
}

export interface CuratedMovie {
  tmdbId: number;
  mediaType?: MediaType;
  seasonCount?: number | null;
  episodeCount?: number | null;
  imdbId: string;
  title: string;
  releaseYear: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  overview: string;
  genres: string[];
  runtimeMinutes: number | null;
  tmdbRating: number | null;
  imdbRating: string | null;
  rtScore: string | null;
  metacriticScore: string | null;
  curatorReason: string;
  matchTag: string;
  isSeed: boolean;
}

export interface MovieListSummary {
  id: string;
  slug: string;
  title: string;
  description: string;
  seedTmdbId: number | null;
  seedMediaType?: MediaType;
  seedTitle: string | null;
  seedYear: string | null;
  seedPosterUrl: string | null;
  vibePrompt: string | null;
  isActive: boolean;
  mdblistListId: number | null;
  mdblistListName: string | null;
  mdblistSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
  itemCount: number;
  movieCount?: number;
  seriesCount?: number;
  previewPosters: string[];
}

export interface MovieListItemRecord extends CuratedMovie {
  id: string;
  listId: string;
  position: number;
  createdAt: string;
}

export interface MovieListDetail {
  id: string;
  slug: string;
  title: string;
  description: string;
  seedTmdbId: number | null;
  seedMediaType?: MediaType;
  seedTitle: string | null;
  seedYear: string | null;
  seedPosterUrl: string | null;
  vibePrompt: string | null;
  isActive: boolean;
  mdblistListId: number | null;
  mdblistListName: string | null;
  mdblistSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: MovieListItemRecord[];
}

export interface AuthUserSummary {
  id: string;
  email: string | null;
}

export interface AppSettings {
  addonToken: string;
  addonName: string;
  useRpdbPosters: boolean;
  manifestVersion: number;
  hasMdblistKey?: boolean;
  mdblistKeyHint?: string | null;
  hasRpdbKey?: boolean;
  rpdbKeyHint?: string | null;
  isOwner?: boolean;
  updatedAt: string;
}

export interface MdblistUserList {
  id: number;
  name: string;
  slug: string;
  description: string;
  mediatype: string;
  items: number;
  movies: number;
  shows: number;
  dynamic: boolean;
  private: boolean;
  userName?: string;
}

export interface StremioCatalog {
  type: "movie" | "series";
  id: string;
  name: string;
  extra?: Array<{ name: string; isRequired?: boolean; options?: string[] }>;
}

export interface StremioManifest {
  id: string;
  version: string;
  name: string;
  description: string;
  logo?: string;
  resources: string[];
  types: string[];
  idPrefixes: string[];
  catalogs: StremioCatalog[];
  behaviorHints?: {
    adult?: boolean;
    p2p?: boolean;
    configurable?: boolean;
    configurationRequired?: boolean;
  };
}

export interface StremioMeta {
  id: string;
  type: "movie" | "series";
  name: string;
  poster?: string;
  posterShape?: "poster" | "square" | "landscape";
  background?: string;
  releaseInfo?: string;
  imdbRating?: string;
  description?: string;
  genres?: string[];
  runtime?: string;
}

export type AiProviderId =
  | "google"
  | "openai"
  | "anthropic"
  | "openai-compatible";

export type AiPresetId =
  | "google"
  | "anthropic"
  | "openai"
  | "openrouter"
  | "groq"
  | "xai"
  | "deepseek"
  | "mistral"
  | "perplexity"
  | "together"
  | "fireworks"
  | "ollama"
  | "custom";

export interface AiConnectionSummary {
  id: string;
  label: string;
  provider: AiProviderId;
  presetId: string;
  model: string;
  baseUrl: string | null;
  keyHint: string;
  isActive: boolean;
  updatedAt: string;
}

export interface AiVaultPublicStatus {
  configured: boolean;
  unlocked: boolean;
  canUseAi: boolean;
  activeConnectionId: string | null;
  activeLabel: string | null;
  provider: AiProviderId | null;
  presetId: string | null;
  model: string | null;
  baseUrl: string | null;
  keyHint: string | null;
  requirePinForAi: boolean;
  updatedAt: string | null;
  connections: AiConnectionSummary[];
}

export interface InterviewOption {
  id: string;
  label: string;
  description: string;
}

export interface InterviewQuestion {
  id: string;
  question: string;
  helperText: string;
  allowMultiple: boolean;
  options: InterviewOption[];
}

export interface InterviewQAEntry {
  question: string;
  selectedOptions: string[];
  customNote?: string;
}

export interface InterviewResponse {
  round: number;
  introMessage: string;
  questions: InterviewQuestion[];
  provider: AiProviderId | "gateway";
  model: string;
}

export interface RecommendResponse {
  seedMovie: CuratedMovie;
  suggestedListTitle: string;
  recommendations: CuratedMovie[];
  source: "ai" | "tmdb-fallback";
  model: string | null;
  warning?: string;
}
