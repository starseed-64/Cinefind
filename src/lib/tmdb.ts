import type { TmdbSearchMovie } from "./types";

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
    crew?: Array<{ name: string; job?: string }>;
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

export interface TmdbMovieFullDetails {
  tmdbId: number;
  imdbId: string | null;
  title: string;
  releaseYear: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  overview: string;
  genres: string[];
  runtimeMinutes: number | null;
  tmdbRating: number | null;
  directors: string[];
  cast: string[];
  keywords: string[];
  fallbackRecommendations: TmdbRawMovieResult[];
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
  const directors = (d.credits?.crew ?? [])
    .filter((c) => c.job === "Director")
    .map((c) => c.name)
    .slice(0, 3);
  const cast = (d.credits?.cast ?? [])
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
    .map((c) => c.name)
    .slice(0, 6);
  const keywords = (d.keywords?.keywords ?? []).map((k) => k.name).slice(0, 12);

  // Deduplicate recommendations + similar for fallback usage
  const seenFallback = new Set<number>([d.id]);
  const fallbackRecommendations: TmdbRawMovieResult[] = [];
  for (const candidate of [
    ...(d.recommendations?.results ?? []),
    ...(d.similar?.results ?? []),
  ]) {
    if (!candidate.id || seenFallback.has(candidate.id)) continue;
    if (!candidate.poster_path) continue;
    seenFallback.add(candidate.id);
    fallbackRecommendations.push(candidate);
  }

  return {
    tmdbId: d.id,
    imdbId: imdbId && imdbId.startsWith("tt") ? imdbId : null,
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
    directors,
    cast,
    keywords,
    fallbackRecommendations,
  };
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
