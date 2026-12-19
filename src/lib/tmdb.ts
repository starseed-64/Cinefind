import type { TmdbSearchMovie } from "./types";
import {
  isYearWithinBounds,
  normalizeYearBounds,
  type ReleaseYearBounds,
} from "./year-bounds";

const TMDB_BASE = "https://api.themoviedb.org/3";
const TMDB_POSTER_BASE = "https://image.tmdb.org/t/p/w500";
const TMDB_BACKDROP_BASE = "https://image.tmdb.org/t/p/w1280";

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
  genre_ids?: number[];
  job?: string;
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

export type FallbackSource = "rec" | "similar" | "director" | "keyword" | "genre";

export interface SmartFallbackCandidate {
  tmdbId: number;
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
  rawRecommendations: TmdbRawMovieResult[];
  rawSimilar: TmdbRawMovieResult[];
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

export async function searchMovies(query: string): Promise<TmdbSearchMovie[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const url = new URL(`${TMDB_BASE}/search/movie`);
  url.searchParams.set("query", trimmed);
  url.searchParams.set("include_adult", "false");
  url.searchParams.set("language", "en-US");
  url.searchParams.set("page", "1");

  const res = await fetch(url.toString(), {
    headers: getHeaders(),
    signal: AbortSignal.timeout(8000),
    next: { revalidate: 300 },
  });

  if (!res.ok) {
    throw new Error(`TMDB search failed with status ${res.status}`);
  }

  const data = (await res.json()) as { results?: TmdbRawMovieResult[] };
  const results = data.results ?? [];

  return results
    .filter((m) => Boolean(m.title))
    .slice(0, 10)
    .map((m) => ({
      tmdbId: m.id,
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
    }));
}

export async function getMovieFullDetails(
  tmdbId: number
): Promise<TmdbMovieFullDetails> {
  const url = new URL(`${TMDB_BASE}/movie/${tmdbId}`);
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
    throw new Error(`TMDB details failed for ${tmdbId} (status ${res.status})`);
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
  const keywords = keywordEntries.map((k) => k.name);
  const keywordIds = keywordEntries.map((k) => k.id);
  const genreEntries = d.genres ?? [];
  const genres = genreEntries.map((g) => g.name);
  const genreIds = genreEntries.map((g) => g.id);

  return {
    tmdbId: d.id,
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
    keywords,
    keywordIds,
    rawRecommendations: d.recommendations?.results ?? [],
    rawSimilar: d.similar?.results ?? [],
  };
}

async function fetchDirectorMovies(directorId: number): Promise<TmdbRawMovieResult[]> {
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
      .slice(0, 6);
  } catch {
    return [];
  }
}

async function fetchDiscoverMovies(
  params: Record<string, string>
): Promise<TmdbRawMovieResult[]> {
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
    return data.results ?? [];
  } catch {
    return [];
  }
}

export async function getSmartFallbackCandidates(
  details: TmdbMovieFullDetails,
  excludeTmdbIds: Set<number>,
  targetAsk: number,
  vibePrompt?: string,
  yearBounds?: ReleaseYearBounds
): Promise<SmartFallbackCandidate[]> {
  const topGenreIds = details.genreIds.slice(0, 2);
  const topKeywordIds = details.keywordIds.slice(0, 6);
  const primaryDirectorId = details.directorIds[0];
  const { minYear, maxYear } = normalizeYearBounds(yearBounds);
  const dateFilterParams: Record<string, string> = {};
  if (minYear !== null) {
    dateFilterParams["primary_release_date.gte"] = `${minYear}-01-01`;
  }
  if (maxYear !== null) {
    dateFilterParams["primary_release_date.lte"] = `${maxYear}-12-31`;
  }

  const [directorResults, keywordResults, genreResults] = await Promise.all([
    primaryDirectorId ? fetchDirectorMovies(primaryDirectorId) : Promise.resolve([]),
    topKeywordIds.length > 0 && details.genreIds.length > 0
      ? fetchDiscoverMovies({
          with_genres: details.genreIds.slice(0, 1).join(","),
          with_keywords: topKeywordIds.join("|"),
          "vote_average.gte": "6.8",
          "vote_count.gte": "300",
          sort_by: "vote_average.desc",
          ...dateFilterParams,
        })
      : Promise.resolve([]),
    topGenreIds.length > 0
      ? fetchDiscoverMovies({
          with_genres: topGenreIds.join(","),
          "vote_average.gte": "7.2",
          "vote_count.gte": "600",
          sort_by: "popularity.desc",
          ...dateFilterParams,
        })
      : Promise.resolve([]),
  ]);

  const pool = new Map<
    number,
    { raw: TmdbRawMovieResult; sources: Set<FallbackSource> }
  >();

  function addToPool(items: TmdbRawMovieResult[], source: FallbackSource) {
    for (const item of items) {
      if (!item.id || excludeTmdbIds.has(item.id)) continue;
      if (!item.poster_path) continue;
      const existing = pool.get(item.id);
      if (existing) {
        existing.sources.add(source);
        if (!existing.raw.genre_ids?.length && item.genre_ids?.length) {
          existing.raw = item;
        }
      } else {
        pool.set(item.id, { raw: item, sources: new Set([source]) });
      }
    }
  }

  addToPool(details.rawRecommendations, "rec");
  addToPool(details.rawSimilar, "similar");
  addToPool(directorResults, "director");
  addToPool(keywordResults, "keyword");
  addToPool(genreResults, "genre");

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
    for (const [id, entry] of pool.entries()) {
      const m = entry.raw;
      const voteCount = m.vote_count ?? 0;
      const voteAverage = m.vote_average ?? 0;
      const releaseYear = Number(extractYear(m.release_date)) || 0;

      if (!isYearWithinBounds(releaseYear, yearBounds)) continue;
      if (strictQuality && (voteCount < 120 || voteAverage < 6.3)) continue;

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

      if (wantsHiddenGems && voteCount >= 120 && voteCount <= 2800 && voteAverage >= 7.0) {
        score += 18;
      }
      if (
        wantedDecadeStart !== null &&
        releaseYear >= wantedDecadeStart &&
        releaseYear < wantedDecadeStart + 10
      ) {
        score += 18;
      }

      scored.push({
        tmdbId: id,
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

  // Cap director-only picks at 3 so the list stays diverse
  const picked: SmartFallbackCandidate[] = [];
  let directorOnlyCount = 0;
  for (const item of ranked) {
    const isDirectorOnly =
      item.sources.length === 1 && item.sources[0] === "director";
    if (isDirectorOnly) {
      if (directorOnlyCount >= 3) continue;
      directorOnlyCount++;
    }
    picked.push(item);
    if (picked.length >= targetAsk) break;
  }

  return picked;
}

export async function getBasicMovieWithImdbId(tmdbId: number): Promise<{
  tmdbId: number;
  imdbId: string;
  title: string;
  releaseYear: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  overview: string;
  genres: string[];
  runtimeMinutes: number | null;
  tmdbRating: number | null;
} | null> {
  const url = new URL(`${TMDB_BASE}/movie/${tmdbId}`);
  url.searchParams.set("append_to_response", "external_ids");
  url.searchParams.set("language", "en-US");

  try {
    const res = await fetch(url.toString(), {
      headers: getHeaders(),
      signal: AbortSignal.timeout(6000),
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;

    const d = (await res.json()) as TmdbMovieDetailsResponse;
    const imdbId = d.external_ids?.imdb_id ?? d.imdb_id ?? null;
    if (!imdbId || !imdbId.startsWith("tt")) return null;

    return {
      tmdbId: d.id,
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

export async function resolveCandidateMovie(title: string, year?: number) {
  const cleanedTitle = title.trim();
  if (!cleanedTitle) return null;

  try {
    const url = new URL(`${TMDB_BASE}/search/movie`);
    url.searchParams.set("query", cleanedTitle);
    url.searchParams.set("include_adult", "false");
    url.searchParams.set("language", "en-US");
    url.searchParams.set("page", "1");
    if (year && year >= 1900 && year <= 2100) {
      url.searchParams.set("year", String(year));
    }

    let res = await fetch(url.toString(), {
      headers: getHeaders(),
      signal: AbortSignal.timeout(6000),
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;

    let data = (await res.json()) as { results?: TmdbRawMovieResult[] };
    let results = data.results ?? [];

    // Retry without year filter if year was slightly off (festival vs theatrical)
    if (results.length === 0 && year) {
      url.searchParams.delete("year");
      res = await fetch(url.toString(), {
        headers: getHeaders(),
        signal: AbortSignal.timeout(6000),
        next: { revalidate: 3600 },
      });
      if (!res.ok) return null;
      data = (await res.json()) as { results?: TmdbRawMovieResult[] };
      results = data.results ?? [];
    }

    if (results.length === 0) return null;

    const targetNorm = normalizeTitle(cleanedTitle);

    const scored = results
      .map((m) => {
        const mTitle = normalizeTitle(m.title ?? "");
        const mOrig = normalizeTitle(m.original_title ?? "");
        const mYear = Number(extractYear(m.release_date)) || 0;

        let score = 0;
        if (mTitle === targetNorm || mOrig === targetNorm) score += 60;
        else if (
          mTitle.includes(targetNorm) ||
          targetNorm.includes(mTitle)
        ) {
          score += 30;
        }

        if (year && mYear) {
          const diff = Math.abs(mYear - year);
          if (diff === 0) score += 35;
          else if (diff === 1) score += 25;
          else if (diff === 2) score += 12;
          else score -= Math.min(diff * 4, 30);
        }

        if (m.poster_path) score += 10;
        score += Math.min((m.vote_count ?? 0) / 500, 15);
        return { m, score };
      })
      .sort((a, b) => b.score - a.score);

    const best = scored[0]?.m;
    if (!best) return null;

    return await getBasicMovieWithImdbId(best.id);
  } catch {
    return null;
  }
}
