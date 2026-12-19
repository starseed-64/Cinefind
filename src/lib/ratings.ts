import type { CuratedMovie, MovieRatings } from "./types";

interface OmdbResponse {
  Response?: "True" | "False";
  imdbRating?: string;
  Metascore?: string;
  Ratings?: Array<{ Source: string; Value: string }>;
}

export async function fetchRatingsForImdbId(
  imdbId: string
): Promise<MovieRatings> {
  const apiKey = process.env.OMDB_API_KEY;
  if (!apiKey || !imdbId || !imdbId.startsWith("tt")) {
    return { imdbRating: null, rtScore: null, metacriticScore: null };
  }

  try {
    const url = new URL("https://www.omdbapi.com/");
    url.searchParams.set("i", imdbId);
    url.searchParams.set("apikey", apiKey);

    const res = await fetch(url.toString(), {
      signal: AbortSignal.timeout(4000),
      next: { revalidate: 86400 },
    });

    if (!res.ok) {
      return { imdbRating: null, rtScore: null, metacriticScore: null };
    }

    const data = (await res.json()) as OmdbResponse;
    if (data.Response !== "True") {
      return { imdbRating: null, rtScore: null, metacriticScore: null };
    }

    const imdbRating =
      data.imdbRating && data.imdbRating !== "N/A" ? data.imdbRating : null;
    const rtEntry = data.Ratings?.find((r) => r.Source === "Rotten Tomatoes");
    const rtScore =
      rtEntry?.Value && rtEntry.Value !== "N/A" ? rtEntry.Value : null;
    const metacriticScore =
      data.Metascore && data.Metascore !== "N/A" ? data.Metascore : null;

    return { imdbRating, rtScore, metacriticScore };
  } catch {
    return { imdbRating: null, rtScore: null, metacriticScore: null };
  }
}

export async function enrichMoviesWithRatings(
  movies: CuratedMovie[]
): Promise<CuratedMovie[]> {
  const results = await Promise.allSettled(
    movies.map((m) => fetchRatingsForImdbId(m.imdbId))
  );

  return movies.map((movie, idx) => {
    const r = results[idx];
    if (r.status === "fulfilled") {
      return {
        ...movie,
        imdbRating: r.value.imdbRating,
        rtScore: r.value.rtScore,
        metacriticScore: r.value.metacriticScore,
      };
    }
    return movie;
  });
}
