import { mediaKey, type MediaType, type TmdbSearchMovie } from "./types";
import {
  isYearWithinBounds,
  normalizeYearBounds,
  type ReleaseYearBounds,
} from "./year-bounds";

const TMDB_BASE = "https://api.themoviedb.org/3";
const TMDB_POSTER_BASE = "https://image.tmdb.org/t/p/w500";
const TMDB_BACKDROP_BASE = "https://image.tmdb.org/t/p/w1280";
const DOCUMENTARY_GENRE_ID = 99;

interface TmdbRawMovieResult {
  id: number;
  title?: string;
  original_title?: string;
  release_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  overview?: string;
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  genre_ids?: number[];
  job?: string;
}

interface TmdbRawTvResult {
  id: number;
  name?: string;
  original_name?: string;
  first_air_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  overview?: string;
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  genre_ids?: number[];
}

interface TmdbMovieDetailsResponse {
  id: number;
  title: string;
  original_title?: string;
  release_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  overview?: string;
  runtime?: number | null;
  vote_average?: number;
  genres?: Array<{ id: number; name: string }>;
  imdb_id?: string | null;
  external_ids?: { imdb_id?: string | null };
  credits?: {
    cast?: Array<{ name: string; character?: string; order?: number }>;
    crew?: Array<{ id: number; name: string; job?: string }>;
  };
  keywords?: {
    keywords?: Array<{ id: number; name: string }>;
  };
  recommendations?: {
    results?: TmdbRawMovieResult[];
  };
  similar?: {
    results?: TmdbRawMovieResult[];
  };
}

interface TmdbTvDetailsResponse {
  id: number;
  name: string;
  original_name?: string;
  first_air_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  overview?: string;
  episode_run_time?: number[];
  last_episode_to_air?: { runtime?: number | null } | null;
  number_of_seasons?: number | null;
  number_of_episodes?: number | null;
  vote_average?: number;
  genres?: Array<{ id: number; name: string }>;
  external_ids?: { imdb_id?: string | null };
  created_by?: Array<{ id: number; name: string }>;
  credits?: {
    cast?: Array<{ name: string; character?: string; order?: number }>;
    crew?: Array<{ id: number; name: string; job?: string }>;
  };
  keywords?: {
    results?: Array<{ id: number; name: string }>;
  };
  recommendations?: {
    results?: TmdbRawTvResult[];
  };
  similar?: {
    results?: TmdbRawTvResult[];
  };
}

export type FallbackSource = "rec" | "similar" | "director" | "keyword" | "genre";

export interface SmartFallbackCandidate {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  sources: FallbackSource[];
  sharedGenreIds: number[];
  score: number;
  voteAverage: number;
  voteCount: number;
  releaseYear: number;
}

export interface TmdbMovieFullDetails {
  tmdbId: number;
  mediaType: MediaType;
  isDocumentary: boolean;
  seasonCount: number | null;
  episodeCount: number | null;
  imdbId: string | null;
  title: string;
  releaseYear: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  overview: string;
  genres: string[];
  genreIds: number[];
  runtimeMinutes: number | null;
  tmdbRating: number | null;
  directors: string[];
  directorIds: number[];
  cast: string[];
  keywords: string[];
  keywordIds: number[];
  rawRecommendations: Array<TmdbRawMovieResult & { mediaType: MediaType }>;
  rawSimilar: Array<TmdbRawMovieResult & { mediaType: MediaType }>;
}

export interface TmdbBasicMediaWithImdb {
  tmdbId: number;
  mediaType: MediaType;
  seasonCount: number | null;
  episodeCount: number | null;
  imdbId: string;
  title: string;
  releaseYear: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  overview: string;
  genres: string[];
  runtimeMinutes: number | null;
  tmdbRating: number | null;
}

function getHeaders(): HeadersInit {
  const token = process.env.TMDB_READ_ACCESS_TOKEN;
  if (!token) {
    throw new Error("Missing TMDB_READ_ACCESS_TOKEN environment variable");
  }
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  };
}

function buildPosterUrl(path?: string | null): string | null {
  return path ? `${TMDB_POSTER_BASE}${path}` : null;
}

function buildBackdropUrl(path?: string | null): string | null {
  return path ? `${TMDB_BACKDROP_BASE}${path}` : null;
}

function extractYear(dateStr?: string): string {
  if (!dateStr || dateStr.length < 4) return "";
  return dateStr.slice(0, 4);
}

function normalizeTitle(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function mapTvResultToRawMovie(t: TmdbRawTvResult): TmdbRawMovieResult & { mediaType: MediaType } {
  return {
    id: t.id,
    mediaType: "tv",
    title: t.name,
    original_title: t.original_name,
    release_date: t.first_air_date,
    poster_path: t.poster_path,
    backdrop_path: t.backdrop_path,
    overview: t.overview,
    vote_average: t.vote_average,
    vote_count: t.vote_count,
    popularity: t.popularity,
    genre_ids: t.genre_ids,
  };
}

export async function searchMovies(query: string): Promise<TmdbSearchMovie[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const movieUrl = new URL(`${TMDB_BASE}/search/movie`);
  movieUrl.searchParams.set("query", trimmed);
  movieUrl.searchParams.set("include_adult", "false");
  movieUrl.searchParams.set("language", "en-US");
  movieUrl.searchParams.set("page", "1");

  const tvUrl = new URL(`${TMDB_BASE}/search/tv`);
  tvUrl.searchParams.set("query", trimmed);
  tvUrl.searchParams.set("include_adult", "false");
  tvUrl.searchParams.set("language", "en-US");
  tvUrl.searchParams.set("page", "1");

  const [movieRes, tvRes] = await Promise.all([
    fetch(movieUrl.toString(), {
      headers: getHeaders(),
      signal: AbortSignal.timeout(8000),
      next: { revalidate: 300 },
    }),
    fetch(tvUrl.toString(), {
      headers: getHeaders(),
      signal: AbortSignal.timeout(8000),
      next: { revalidate: 300 },
    }).catch(() => null),
  ]);

  if (!movieRes.ok) {
    throw new Error(`TMDB search failed with status ${movieRes.status}`);
  }

  const movieData = (await movieRes.json()) as { results?: TmdbRawMovieResult[] };
  const tvData =
    tvRes && tvRes.ok
      ? ((await tvRes.json()) as { results?: TmdbRawTvResult[] })
      : { results: [] };

  const movies: Array<TmdbSearchMovie & { popularity: number }> = (
    movieData.results ?? []
  )
    .filter((m) => Boolean(m.title))
    .map((m) => ({
      tmdbId: m.id,
      mediaType: "movie" as const,
      isDocumentary: (m.genre_ids ?? []).includes(DOCUMENTARY_GENRE_ID),
      title: m.title ?? "Untitled",
      originalTitle: m.original_title ?? m.title ?? "Untitled",
      releaseYear: extractYear(m.release_date),
      posterUrl: buildPosterUrl(m.poster_path),
      backdropUrl: buildBackdropUrl(m.backdrop_path),
      overview: m.overview ?? "",
      tmdbRating:
        typeof m.vote_average === "number" && m.vote_average > 0
          ? Number(m.vote_average.toFixed(1))
          : null,
      voteCount: m.vote_count ?? 0,
      popularity: m.popularity ?? 0,
    }));

  // Only include documentary series from TV search.
  const docSeries: Array<TmdbSearchMovie & { popularity: number }> = (
    tvData.results ?? []
  )
    .filter(
      (t) =>
        Boolean(t.name) && (t.genre_ids ?? []).includes(DOCUMENTARY_GENRE_ID)
    )
    .map((t) => ({
      tmdbId: t.id,
      mediaType: "tv" as const,
      isDocumentary: true,
      title: t.name ?? "Untitled",
      originalTitle: t.original_name ?? t.name ?? "Untitled",
      releaseYear: extractYear(t.first_air_date),
      posterUrl: buildPosterUrl(t.poster_path),
      backdropUrl: buildBackdropUrl(t.backdrop_path),
      overview: t.overview ?? "",
      tmdbRating:
        typeof t.vote_average === "number" && t.vote_average > 0
          ? Number(t.vote_average.toFixed(1))
          : null,
      voteCount: t.vote_count ?? 0,
      popularity: t.popularity ?? 0,
    }));

  const targetNorm = normalizeTitle(trimmed);
  const combined = [...movies, ...docSeries]
    .map((item) => {
      const titleNorm = normalizeTitle(item.title);
      const origNorm = normalizeTitle(item.originalTitle);
      let score = 0;
      if (titleNorm === targetNorm || origNorm === targetNorm) score += 100;
      else if (titleNorm.startsWith(targetNorm) || origNorm.startsWith(targetNorm)) {
        score += 65;
      } else if (titleNorm.includes(targetNorm) || origNorm.includes(targetNorm)) {
        score += 35;
      }
      if (item.posterUrl) score += 10;
      score += Math.min(item.popularity * 0.6, 30);
      score += Math.min(Math.log10(item.voteCount + 1) * 9, 28);
      return { item, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map(({ item }) => ({
      tmdbId: item.tmdbId,
      mediaType: item.mediaType,
      isDocumentary: item.isDocumentary,
      title: item.title,
      originalTitle: item.originalTitle,
      releaseYear: item.releaseYear,
      posterUrl: item.posterUrl,
      backdropUrl: item.backdropUrl,
      overview: item.overview,
      tmdbRating: item.tmdbRating,
      voteCount: item.voteCount,
    }));

  return combined;
}

export async function getMovieFullDetails(
  tmdbId: number,
  mediaType: MediaType = "movie"
): Promise<TmdbMovieFullDetails> {
  const endpoint = mediaType === "tv" ? "tv" : "movie";
  const url = new URL(`${TMDB_BASE}/${endpoint}/${tmdbId}`);
  url.searchParams.set(
    "append_to_response",
    "external_ids,credits,keywords,recommendations,similar"
  );
  url.searchParams.set("language", "en-US");

  const res = await fetch(url.toString(), {
    headers: getHeaders(),
    signal: AbortSignal.timeout(8000),
    next: { revalidate: 3600 },
  });

  if (!res.ok) {
    throw new Error(
      `TMDB ${endpoint} details failed for ${tmdbId} (status ${res.status})`
    );
  }

  if (mediaType === "tv") {
    const d = (await res.json()) as TmdbTvDetailsResponse;
    const imdbId = d.external_ids?.imdb_id ?? null;
    const createdBy = (d.created_by ?? []).slice(0, 3);
    const crewDirectors = (d.credits?.crew ?? [])
      .filter((c) => c.job === "Director" || c.job === "Executive Producer")
      .slice(0, 3);
    const directorEntries = createdBy.length > 0 ? createdBy : crewDirectors;
    const directors = directorEntries.map((c) => c.name);
    const directorIds = createdBy.map((c) => c.id);
    const cast = (d.credits?.cast ?? [])
      .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
      .map((c) => c.name)
      .slice(0, 6);
    const keywordEntries = (d.keywords?.results ?? []).slice(0, 12);
    const genreEntries = d.genres ?? [];
    const genreIds = genreEntries.map((g) => g.id);
    const runtimeMinutes =
      (Array.isArray(d.episode_run_time) && d.episode_run_time[0] > 0
        ? d.episode_run_time[0]
        : null) ??
      (d.last_episode_to_air?.runtime && d.last_episode_to_air.runtime > 0
        ? d.last_episode_to_air.runtime
        : null);

    return {
      tmdbId: d.id,
      mediaType: "tv",
      isDocumentary: genreIds.includes(DOCUMENTARY_GENRE_ID),
      seasonCount:
        typeof d.number_of_seasons === "number" && d.number_of_seasons > 0
          ? d.number_of_seasons
          : null,
      episodeCount:
        typeof d.number_of_episodes === "number" && d.number_of_episodes > 0
          ? d.number_of_episodes
          : null,
      imdbId: imdbId && imdbId.startsWith("tt") ? imdbId : null,
      title: d.name,
      releaseYear: extractYear(d.first_air_date),
      posterUrl: buildPosterUrl(d.poster_path),
      backdropUrl: buildBackdropUrl(d.backdrop_path),
      overview: d.overview ?? "",
      genres: genreEntries.map((g) => g.name),
      genreIds,
      runtimeMinutes,
      tmdbRating:
        typeof d.vote_average === "number" && d.vote_average > 0
          ? Number(d.vote_average.toFixed(1))
          : null,
      directors,
      directorIds,
      cast,
      keywords: keywordEntries.map((k) => k.name),
      keywordIds: keywordEntries.map((k) => k.id),
      rawRecommendations: (d.recommendations?.results ?? []).map(
        mapTvResultToRawMovie
      ),
      rawSimilar: (d.similar?.results ?? []).map(mapTvResultToRawMovie),
    };
  }

  const d = (await res.json()) as TmdbMovieDetailsResponse;
  const imdbId = d.external_ids?.imdb_id ?? d.imdb_id ?? null;
  const directorEntries = (d.credits?.crew ?? [])
    .filter((c) => c.job === "Director")
    .slice(0, 3);
  const directors = directorEntries.map((c) => c.name);
  const directorIds = directorEntries.map((c) => c.id);
  const cast = (d.credits?.cast ?? [])
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
    .map((c) => c.name)
    .slice(0, 6);
  const keywordEntries = (d.keywords?.keywords ?? []).slice(0, 12);
  const genreEntries = d.genres ?? [];
  const genres = genreEntries.map((g) => g.name);
  const genreIds = genreEntries.map((g) => g.id);

  return {
    tmdbId: d.id,
    mediaType: "movie",
    isDocumentary: genreIds.includes(DOCUMENTARY_GENRE_ID),
    seasonCount: null,
    episodeCount: null,
    imdbId: imdbId && imdbId.startsWith("tt") ? imdbId : null,
    title: d.title,
    releaseYear: extractYear(d.release_date),
    posterUrl: buildPosterUrl(d.poster_path),
    backdropUrl: buildBackdropUrl(d.backdrop_path),
    overview: d.overview ?? "",
    genres,
    genreIds,
    runtimeMinutes:
      typeof d.runtime === "number" && d.runtime > 0 ? d.runtime : null,
    tmdbRating:
      typeof d.vote_average === "number" && d.vote_average > 0
        ? Number(d.vote_average.toFixed(1))
        : null,
    directors,
    directorIds,
    cast,
    keywords: keywordEntries.map((k) => k.name),
    keywordIds: keywordEntries.map((k) => k.id),
    rawRecommendations: (d.recommendations?.results ?? []).map((r) => ({
      ...r,
      mediaType: "movie" as const,
    })),
    rawSimilar: (d.similar?.results ?? []).map((r) => ({
      ...r,
      mediaType: "movie" as const,
    })),
  };
}

async function fetchDirectorMovies(
  directorId: number
): Promise<Array<TmdbRawMovieResult & { mediaType: MediaType }>> {
  try {
    const res = await fetch(
      `${TMDB_BASE}/person/${directorId}/movie_credits?language=en-US`,
      {
        headers: getHeaders(),
        signal: AbortSignal.timeout(5000),
        next: { revalidate: 3600 },
      }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { crew?: TmdbRawMovieResult[] };
    return (data.crew ?? [])
      .filter((c) => c.job === "Director" && Boolean(c.poster_path))
      .sort(
        (a, b) =>
          (b.vote_average ?? 0) * Math.log10((b.vote_count ?? 0) + 1) -
          (a.vote_average ?? 0) * Math.log10((a.vote_count ?? 0) + 1)
      )
      .slice(0, 6)
      .map((r) => ({ ...r, mediaType: "movie" as const }));
  } catch {
    return [];
  }
}

async function fetchDiscoverMovies(
  params: Record<string, string>
): Promise<Array<TmdbRawMovieResult & { mediaType: MediaType }>> {
  try {
    const url = new URL(`${TMDB_BASE}/discover/movie`);
    url.searchParams.set("include_adult", "false");
    url.searchParams.set("language", "en-US");
    url.searchParams.set("page", "1");
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, v);
    }
    const res = await fetch(url.toString(), {
      headers: getHeaders(),
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 3600 },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: TmdbRawMovieResult[] };
    return (data.results ?? []).map((r) => ({ ...r, mediaType: "movie" as const }));
  } catch {
    return [];
  }
}

async function fetchDiscoverDocSeries(
  params: Record<string, string>
): Promise<Array<TmdbRawMovieResult & { mediaType: MediaType }>> {
  try {
    const url = new URL(`${TMDB_BASE}/discover/tv`);
    url.searchParams.set("include_adult", "false");
    url.searchParams.set("language", "en-US");
    url.searchParams.set("page", "1");
    url.searchParams.set("with_genres", String(DOCUMENTARY_GENRE_ID));
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, v);
    }
    const res = await fetch(url.toString(), {
      headers: getHeaders(),
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 3600 },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: TmdbRawTvResult[] };
    return (data.results ?? []).map(mapTvResultToRawMovie);
  } catch {
    return [];
  }
}

export async function getSmartFallbackCandidates(
  details: TmdbMovieFullDetails,
  excludeKeys: Set<string>,
  targetAsk: number,
  vibePrompt?: string,
  yearBounds?: ReleaseYearBounds,
  options?: { includeDocSeries?: boolean }
): Promise<SmartFallbackCandidate[]> {
  const isDocMode =
    details.isDocumentary ||
    details.mediaType === "tv" ||
    Boolean(options?.includeDocSeries);
  const topGenreIds = details.genreIds.slice(0, 2);
  const topKeywordIds = details.keywordIds.slice(0, 6);
  const primaryDirectorId = details.directorIds[0];
  const { minYear, maxYear } = normalizeYearBounds(yearBounds);
  const movieDateParams: Record<string, string> = {};
  const tvDateParams: Record<string, string> = {};
  if (minYear !== null) {
    movieDateParams["primary_release_date.gte"] = `${minYear}-01-01`;
    tvDateParams["first_air_date.gte"] = `${minYear}-01-01`;
  }
  if (maxYear !== null) {
    movieDateParams["primary_release_date.lte"] = `${maxYear}-12-31`;
    tvDateParams["first_air_date.lte"] = `${maxYear}-12-31`;
  }

  const [
    directorResults,
    keywordMovieResults,
    genreMovieResults,
    keywordTvResults,
    popularTvResults,
  ] = await Promise.all([
    primaryDirectorId && details.mediaType === "movie"
      ? fetchDirectorMovies(primaryDirectorId)
      : Promise.resolve([]),
    topKeywordIds.length > 0 && (details.genreIds.length > 0 || isDocMode)
      ? fetchDiscoverMovies({
          with_genres: isDocMode
            ? String(DOCUMENTARY_GENRE_ID)
            : details.genreIds.slice(0, 1).join(","),
          with_keywords: topKeywordIds.join("|"),
          "vote_average.gte": isDocMode ? "6.5" : "6.8",
          "vote_count.gte": isDocMode ? "25" : "300",
          sort_by: "vote_average.desc",
          ...movieDateParams,
        })
      : Promise.resolve([]),
    topGenreIds.length > 0 || isDocMode
      ? fetchDiscoverMovies({
          with_genres: isDocMode
            ? String(DOCUMENTARY_GENRE_ID)
            : topGenreIds.join(","),
          "vote_average.gte": isDocMode ? "6.8" : "7.2",
          "vote_count.gte": isDocMode ? "40" : "600",
          sort_by: "popularity.desc",
          ...movieDateParams,
        })
      : Promise.resolve([]),
    isDocMode && topKeywordIds.length > 0
      ? fetchDiscoverDocSeries({
          with_keywords: topKeywordIds.join("|"),
          "vote_average.gte": "6.8",
          "vote_count.gte": "20",
          sort_by: "vote_average.desc",
          ...tvDateParams,
        })
      : Promise.resolve([]),
    isDocMode
      ? fetchDiscoverDocSeries({
          "vote_average.gte": "7.0",
          "vote_count.gte": "40",
          sort_by: "popularity.desc",
          ...tvDateParams,
        })
      : Promise.resolve([]),
  ]);

  const pool = new Map<
    string,
    { raw: TmdbRawMovieResult & { mediaType: MediaType }; sources: Set<FallbackSource> }
  >();

  function addToPool(
    items: Array<TmdbRawMovieResult & { mediaType: MediaType }>,
    source: FallbackSource,
    requireDocGenre = false
  ) {
    for (const item of items) {
      if (!item.id || !item.poster_path) continue;
      if (
        requireDocGenre &&
        item.genre_ids?.length &&
        !item.genre_ids.includes(DOCUMENTARY_GENRE_ID)
      ) {
        continue;
      }
      const key = mediaKey({ tmdbId: item.id, mediaType: item.mediaType });
      if (excludeKeys.has(key)) continue;
      const existing = pool.get(key);
      if (existing) {
        existing.sources.add(source);
        if (!existing.raw.genre_ids?.length && item.genre_ids?.length) {
          existing.raw = item;
        }
      } else {
        pool.set(key, { raw: item, sources: new Set([source]) });
      }
    }
  }

  addToPool(details.rawRecommendations, "rec", details.mediaType === "tv");
  addToPool(details.rawSimilar, "similar", details.mediaType === "tv");
  addToPool(directorResults, "director");
  addToPool(keywordMovieResults, "keyword");
  addToPool(genreMovieResults, "genre");
  addToPool(keywordTvResults, "keyword");
  addToPool(popularTvResults, "genre");

  const seedGenreSet = new Set(details.genreIds);
  const vibeLower = (vibePrompt ?? "").toLowerCase();
  const wantsHiddenGems =
    vibeLower.includes("hidden") ||
    vibeLower.includes("underrated") ||
    vibeLower.includes("lesser") ||
    vibeLower.includes("obscure");

  const decadeMatch = vibeLower.match(/\b(19\d0|20\d0)s?\b/);
  const shortDecadeMatch = !decadeMatch ? vibeLower.match(/\b([789]0)s\b/) : null;
  let wantedDecadeStart: number | null = null;
  if (decadeMatch) {
    const yr = Number(decadeMatch[1]);
    wantedDecadeStart = Math.floor(yr / 10) * 10;
  } else if (shortDecadeMatch) {
    wantedDecadeStart = 1900 + Number(shortDecadeMatch[1]);
  }

  const sourceWeights: Record<FallbackSource, number> = {
    rec: 26,
    keyword: 24,
    director: 22,
    similar: 14,
    genre: 12,
  };

  function scoreEntries(strictQuality: boolean): SmartFallbackCandidate[] {
    const scored: SmartFallbackCandidate[] = [];
    for (const entry of pool.values()) {
      const m = entry.raw;
      const voteCount = m.vote_count ?? 0;
      const voteAverage = m.vote_average ?? 0;
      const releaseYear = Number(extractYear(m.release_date)) || 0;

      if (!isYearWithinBounds(releaseYear, yearBounds)) continue;
      if (strictQuality) {
        if (isDocMode) {
          if (voteCount < 20 || voteAverage < 6.2) continue;
        } else if (voteCount < 120 || voteAverage < 6.3) {
          continue;
        }
      }

      const sources = Array.from(entry.sources);
      let score = 0;
      for (const s of sources) score += sourceWeights[s];
      if (sources.length > 1) score += (sources.length - 1) * 16;

      const candidateGenres = m.genre_ids ?? [];
      const sharedGenreIds = candidateGenres.filter((g) => seedGenreSet.has(g));
      const unionSize = new Set([...details.genreIds, ...candidateGenres]).size || 1;
      score += (sharedGenreIds.length / unionSize) * 22;

      score += (voteAverage - 6.5) * 14;
      score += Math.min(Math.log10(voteCount + 1) * 4, 16);

      if (wantsHiddenGems) {
        const minVotes = isDocMode ? 20 : 120;
        const maxVotes = isDocMode ? 800 : 2800;
        if (voteCount >= minVotes && voteCount <= maxVotes && voteAverage >= 7.0) {
          score += 18;
        }
      }
      if (
        wantedDecadeStart !== null &&
        releaseYear >= wantedDecadeStart &&
        releaseYear < wantedDecadeStart + 10
      ) {
        score += 18;
      }

      scored.push({
        tmdbId: m.id,
        mediaType: m.mediaType,
        title: m.title ?? "Untitled",
        sources,
        sharedGenreIds,
        score,
        voteAverage,
        voteCount,
        releaseYear,
      });
    }
    return scored.sort((a, b) => b.score - a.score);
  }

  let ranked = scoreEntries(true);
  if (ranked.length < Math.min(targetAsk, 8)) {
    ranked = scoreEntries(false);
  }

  // Cap director-only picks at 3 so the list stays diverse.
  const filtered: SmartFallbackCandidate[] = [];
  let directorOnlyCount = 0;
  for (const item of ranked) {
    const isDirectorOnly =
      item.sources.length === 1 && item.sources[0] === "director";
    if (isDirectorOnly) {
      if (directorOnlyCount >= 3) continue;
      directorOnlyCount++;
    }
    filtered.push(item);
  }

  if (isDocMode) {
    // Interleave documentary films and docuseries when both exist so neither crowds out the other.
    const movieCandidates = filtered.filter((c) => c.mediaType === "movie");
    const tvCandidates = filtered.filter((c) => c.mediaType === "tv");
    if (movieCandidates.length > 0 && tvCandidates.length > 0) {
      const mixed: SmartFallbackCandidate[] = [];
      let mi = 0;
      let ti = 0;
      const preferTvFirst = details.mediaType === "tv";
      while (mixed.length < targetAsk && (mi < movieCandidates.length || ti < tvCandidates.length)) {
        if (preferTvFirst) {
          if (ti < tvCandidates.length) mixed.push(tvCandidates[ti++]);
          if (mixed.length < targetAsk && mi < movieCandidates.length) {
            mixed.push(movieCandidates[mi++]);
          }
          if (mixed.length < targetAsk && ti < tvCandidates.length) {
            mixed.push(tvCandidates[ti++]);
          }
        } else {
          if (mi < movieCandidates.length) mixed.push(movieCandidates[mi++]);
          if (mixed.length < targetAsk && mi < movieCandidates.length) {
            mixed.push(movieCandidates[mi++]);
          }
          if (mixed.length < targetAsk && ti < tvCandidates.length) {
            mixed.push(tvCandidates[ti++]);
          }
        }
      }
      return mixed;
    }
  }

  return filtered.slice(0, targetAsk);
}

export async function getBasicMovieWithImdbId(
  tmdbId: number,
  mediaType: MediaType = "movie"
): Promise<TmdbBasicMediaWithImdb | null> {
  const endpoint = mediaType === "tv" ? "tv" : "movie";
  const url = new URL(`${TMDB_BASE}/${endpoint}/${tmdbId}`);
  url.searchParams.set("append_to_response", "external_ids");
  url.searchParams.set("language", "en-US");

  try {
    const res = await fetch(url.toString(), {
      headers: getHeaders(),
      signal: AbortSignal.timeout(6000),
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;

    if (mediaType === "tv") {
      const d = (await res.json()) as TmdbTvDetailsResponse;
      const imdbId = d.external_ids?.imdb_id ?? null;
      if (!imdbId || !imdbId.startsWith("tt")) return null;
      const runtimeMinutes =
        (Array.isArray(d.episode_run_time) && d.episode_run_time[0] > 0
          ? d.episode_run_time[0]
          : null) ??
        (d.last_episode_to_air?.runtime && d.last_episode_to_air.runtime > 0
          ? d.last_episode_to_air.runtime
          : null);

      return {
        tmdbId: d.id,
        mediaType: "tv",
        seasonCount:
          typeof d.number_of_seasons === "number" && d.number_of_seasons > 0
            ? d.number_of_seasons
            : null,
        episodeCount:
          typeof d.number_of_episodes === "number" && d.number_of_episodes > 0
            ? d.number_of_episodes
            : null,
        imdbId,
        title: d.name,
        releaseYear: extractYear(d.first_air_date),
        posterUrl: buildPosterUrl(d.poster_path),
        backdropUrl: buildBackdropUrl(d.backdrop_path),
        overview: d.overview ?? "",
        genres: (d.genres ?? []).map((g) => g.name),
        runtimeMinutes,
        tmdbRating:
          typeof d.vote_average === "number" && d.vote_average > 0
            ? Number(d.vote_average.toFixed(1))
            : null,
      };
    }

    const d = (await res.json()) as TmdbMovieDetailsResponse;
    const imdbId = d.external_ids?.imdb_id ?? d.imdb_id ?? null;
    if (!imdbId || !imdbId.startsWith("tt")) return null;

    return {
      tmdbId: d.id,
      mediaType: "movie",
      seasonCount: null,
      episodeCount: null,
      imdbId,
      title: d.title,
      releaseYear: extractYear(d.release_date),
      posterUrl: buildPosterUrl(d.poster_path),
      backdropUrl: buildBackdropUrl(d.backdrop_path),
      overview: d.overview ?? "",
      genres: (d.genres ?? []).map((g) => g.name),
      runtimeMinutes:
        typeof d.runtime === "number" && d.runtime > 0 ? d.runtime : null,
      tmdbRating:
        typeof d.vote_average === "number" && d.vote_average > 0
          ? Number(d.vote_average.toFixed(1))
          : null,
    };
  } catch {
    return null;
  }
}

async function searchSingleMediaCandidates(
  endpoint: "movie" | "tv",
  cleanedTitle: string,
  year?: number
): Promise<Array<{ id: number; mediaType: MediaType; title: string; originalTitle: string; year: number; posterPath: string | null; voteCount: number; genreIds: number[] }>> {
  const url = new URL(`${TMDB_BASE}/search/${endpoint}`);
  url.searchParams.set("query", cleanedTitle);
  url.searchParams.set("include_adult", "false");
  url.searchParams.set("language", "en-US");
  url.searchParams.set("page", "1");
  if (year && year >= 1900 && year <= 2100) {
    url.searchParams.set(
      endpoint === "tv" ? "first_air_date_year" : "year",
      String(year)
    );
  }

  let res = await fetch(url.toString(), {
    headers: getHeaders(),
    signal: AbortSignal.timeout(6000),
    next: { revalidate: 3600 },
  });
  if (!res.ok) return [];

  let results: Array<Record<string, unknown>> =
    ((await res.json()) as { results?: Array<Record<string, unknown>> }).results ?? [];

  if (results.length === 0 && year) {
    url.searchParams.delete(endpoint === "tv" ? "first_air_date_year" : "year");
    res = await fetch(url.toString(), {
      headers: getHeaders(),
      signal: AbortSignal.timeout(6000),
      next: { revalidate: 3600 },
    });
    if (!res.ok) return [];
    results =
      ((await res.json()) as { results?: Array<Record<string, unknown>> }).results ?? [];
  }

  return results.map((r) => ({
    id: Number(r.id),
    mediaType: endpoint,
    title: String((endpoint === "tv" ? r.name : r.title) ?? ""),
    originalTitle: String((endpoint === "tv" ? r.original_name : r.original_title) ?? ""),
    year: Number(extractYear(String((endpoint === "tv" ? r.first_air_date : r.release_date) ?? ""))) || 0,
    posterPath: typeof r.poster_path === "string" ? r.poster_path : null,
    voteCount: typeof r.vote_count === "number" ? r.vote_count : 0,
    genreIds: Array.isArray(r.genre_ids) ? (r.genre_ids as number[]) : [],
  }));
}

function scoreCandidateMatch(
  candidate: {
    title: string;
    originalTitle: string;
    year: number;
    posterPath: string | null;
    voteCount: number;
    genreIds: number[];
    mediaType: MediaType;
  },
  targetNorm: string,
  year?: number,
  preferredMediaType?: MediaType
): number {
  const mTitle = normalizeTitle(candidate.title);
  const mOrig = normalizeTitle(candidate.originalTitle);

  let score = 0;
  if (mTitle === targetNorm || mOrig === targetNorm) score += 60;
  else if (mTitle.includes(targetNorm) || targetNorm.includes(mTitle)) {
    score += 30;
  }

  if (year && candidate.year) {
    const diff = Math.abs(candidate.year - year);
    if (diff === 0) score += 35;
    else if (diff === 1) score += 25;
    else if (diff === 2) score += 12;
    else score -= Math.min(diff * 4, 30);
  }

  if (candidate.posterPath) score += 10;
  if (candidate.genreIds.includes(DOCUMENTARY_GENRE_ID)) score += 6;
  if (preferredMediaType && candidate.mediaType === preferredMediaType) score += 10;
  score += Math.min(candidate.voteCount / 500, 15);
  return score;
}

export async function resolveCandidateMovie(
  title: string,
  year?: number,
  options?: { preferredMediaType?: MediaType; allowDocSeries?: boolean }
): Promise<TmdbBasicMediaWithImdb | null> {
  const cleanedTitle = title.trim();
  if (!cleanedTitle) return null;
  const targetNorm = normalizeTitle(cleanedTitle);

  try {
    if (!options?.allowDocSeries) {
      const movieResults = await searchSingleMediaCandidates("movie", cleanedTitle, year);
      const best = movieResults
        .map((c) => ({ c, score: scoreCandidateMatch(c, targetNorm, year, "movie") }))
        .sort((a, b) => b.score - a.score)[0]?.c;
      if (!best) return null;
      return await getBasicMovieWithImdbId(best.id, "movie");
    }

    if (options.preferredMediaType === "tv") {
      const tvResults = await searchSingleMediaCandidates("tv", cleanedTitle, year);
      const bestTv = tvResults
        .filter((c) => c.genreIds.includes(DOCUMENTARY_GENRE_ID) || tvResults.length === 1)
        .map((c) => ({ c, score: scoreCandidateMatch(c, targetNorm, year, "tv") }))
        .sort((a, b) => b.score - a.score)[0]?.c;
      if (bestTv) {
        const resolvedTv = await getBasicMovieWithImdbId(bestTv.id, "tv");
        if (resolvedTv) return resolvedTv;
      }
      const movieFallback = await searchSingleMediaCandidates("movie", cleanedTitle, year);
      const bestMovie = movieFallback
        .map((c) => ({ c, score: scoreCandidateMatch(c, targetNorm, year, "movie") }))
        .sort((a, b) => b.score - a.score)[0]?.c;
      return bestMovie ? await getBasicMovieWithImdbId(bestMovie.id, "movie") : null;
    }

    const [movieResults, tvResults] = await Promise.all([
      searchSingleMediaCandidates("movie", cleanedTitle, year),
      searchSingleMediaCandidates("tv", cleanedTitle, year),
    ]);
    const docTvResults = tvResults.filter((c) =>
      c.genreIds.includes(DOCUMENTARY_GENRE_ID)
    );
    const ranked = [...movieResults, ...docTvResults]
      .map((c) => ({
        c,
        score: scoreCandidateMatch(c, targetNorm, year, options.preferredMediaType),
      }))
      .sort((a, b) => b.score - a.score);

    const best = ranked[0]?.c;
    if (!best) return null;
    return await getBasicMovieWithImdbId(best.id, best.mediaType);
  } catch {
    return null;
  }
}
