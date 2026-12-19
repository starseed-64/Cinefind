import { generateText, Output } from "ai";
import { z } from "zod";
import {
  getBasicMovieWithImdbId,
  getMovieFullDetails,
  resolveCandidateMovie,
} from "./tmdb";
import { enrichMoviesWithRatings } from "./ratings";
import type { CuratedMovie, RecommendResponse } from "./types";

const CuratorResponseSchema = z.object({
  suggestedListTitle: z
    .string()
    .describe("A short, evocative list title (3-6 words) matching the mood."),
  recommendations: z
    .array(
      z.object({
        title: z.string().describe("Exact theatrical release title of the film."),
        year: z
          .number()
          .int()
          .describe("4-digit theatrical release year."),
        matchTag: z
          .string()
          .describe(
            "Short 2-4 word vibe tag (e.g. 'Mind-Bending Heist', 'Slow-Burn Neo-Noir')."
          ),
        reason: z
          .string()
          .describe(
            "One crisp, spoiler-free sentence explaining why fans of the seed film will love this match."
          ),
      })
    )
    .describe("Ordered list of similar feature films, best matches first."),
});

export interface CurateOptions {
  seedTmdbId: number;
  vibePrompt?: string;
  count?: number;
  excludeTmdbIds?: number[];
  excludeTitles?: string[];
}

export async function curateSimilarMovies(
  opts: CurateOptions
): Promise<RecommendResponse> {
  const targetCount = Math.min(Math.max(opts.count ?? 12, 4), 20);
  const candidateAsk = targetCount + 5;
  const excludeTmdbSet = new Set<number>([
    opts.seedTmdbId,
    ...(opts.excludeTmdbIds ?? []),
  ]);
  const excludeTitles = (opts.excludeTitles ?? []).filter(Boolean);

  const seedDetails = await getMovieFullDetails(opts.seedTmdbId);

  const seedMovieBase: CuratedMovie = {
    tmdbId: seedDetails.tmdbId,
    imdbId: seedDetails.imdbId ?? "",
    title: seedDetails.title,
    releaseYear: seedDetails.releaseYear,
    posterUrl: seedDetails.posterUrl,
    backdropUrl: seedDetails.backdropUrl,
    overview: seedDetails.overview,
    genres: seedDetails.genres,
    runtimeMinutes: seedDetails.runtimeMinutes,
    tmdbRating: seedDetails.tmdbRating,
    imdbRating: null,
    rtScore: null,
    metacriticScore: null,
    curatorReason: "The seed movie inspiring this curated list.",
    matchTag: "Seed Movie",
    isSeed: true,
  };

  const modelId = process.env.AI_GATEWAY_MODEL || "google/gemini-2.5-flash";
  let source: "ai" | "tmdb-fallback" = "ai";
  let usedModel: string | null = modelId;
  let warning: string | undefined;
  let suggestedListTitle = `If You Loved ${seedDetails.title}`;
  let curatedMovies: CuratedMovie[] = [];

  try {
    const contextLines = [
      `Seed movie: "${seedDetails.title}" (${seedDetails.releaseYear || "Unknown year"})`,
      seedDetails.directors.length > 0
        ? `Director(s): ${seedDetails.directors.join(", ")}`
        : null,
      seedDetails.genres.length > 0
        ? `Genres: ${seedDetails.genres.join(", ")}`
        : null,
      seedDetails.cast.length > 0
        ? `Lead cast: ${seedDetails.cast.join(", ")}`
        : null,
      seedDetails.keywords.length > 0
        ? `Key themes & motifs: ${seedDetails.keywords.join(", ")}`
        : null,
      seedDetails.overview ? `Plot summary: ${seedDetails.overview}` : null,
      opts.vibePrompt?.trim()
        ? `\nUser's curation direction / mood preference: "${opts.vibePrompt.trim()}"`
        : null,
      excludeTitles.length > 0
        ? `\nDo NOT recommend the seed movie or any of these already-listed films: ${excludeTitles.join(", ")}`
        : `\nDo NOT recommend "${seedDetails.title}" itself.`,
    ]
      .filter(Boolean)
      .join("\n");

    const { output } = await generateText({
      model: modelId,
      output: Output.object({ schema: CuratorResponseSchema }),
      system: [
        "You are an expert cinema curator creating movie recommendation lists for a film lover.",
        "Prioritize deep tonal, thematic, visual, structural, and emotional resonance over lazy surface-level genre overlap.",
        "Mix acclaimed essentials with compelling under-the-radar gems when appropriate.",
        "Only recommend real, released feature films (no TV series, no shorts, no unreleased movies).",
        "Keep each curator reason to ONE vivid, spoiler-free sentence.",
      ].join(" "),
      prompt: `${contextLines}\n\nRecommend exactly ${candidateAsk} distinct feature films ordered from strongest match to most adventurous pick. Also propose a crisp, evocative list title (3-6 words).`,
    });

    if (output?.suggestedListTitle?.trim()) {
      suggestedListTitle = output.suggestedListTitle.trim();
    }

    const aiCandidates = output?.recommendations ?? [];
    const resolvedResults = await Promise.allSettled(
      aiCandidates.map((rec) => resolveCandidateMovie(rec.title, rec.year))
    );

    const seenImdb = new Set<string>(
      seedDetails.imdbId ? [seedDetails.imdbId] : []
    );
    const seenTmdb = new Set<number>(excludeTmdbSet);

    for (let i = 0; i < aiCandidates.length; i++) {
      const rec = aiCandidates[i];
      const settled = resolvedResults[i];
      if (settled.status !== "fulfilled" || !settled.value) continue;

      const resolved = settled.value;
      if (seenTmdb.has(resolved.tmdbId) || seenImdb.has(resolved.imdbId)) {
        continue;
      }

      seenTmdb.add(resolved.tmdbId);
      seenImdb.add(resolved.imdbId);

      curatedMovies.push({
        ...resolved,
        imdbRating: null,
        rtScore: null,
        metacriticScore: null,
        curatorReason: rec.reason.trim(),
        matchTag: rec.matchTag.trim().slice(0, 40),
        isSeed: false,
      });

      if (curatedMovies.length >= targetCount) break;
    }

    if (curatedMovies.length < Math.min(4, targetCount)) {
      throw new Error(
        `AI returned only ${curatedMovies.length} TMDB-verified movies`
      );
    }
  } catch (err) {
    source = "tmdb-fallback";
    usedModel = null;
    warning =
      err instanceof Error
        ? `AI curator unavailable (${err.message.slice(0, 120)}). Showing verified TMDB recommendations instead.`
        : "AI curator unavailable. Showing verified TMDB recommendations instead.";

    const seenTmdb = new Set<number>(excludeTmdbSet);
    const seenImdb = new Set<string>(
      seedDetails.imdbId ? [seedDetails.imdbId] : []
    );

    const fallbackPool = seedDetails.fallbackRecommendations
      .filter((m) => !seenTmdb.has(m.id))
      .slice(0, candidateAsk);

    const resolvedFallback = await Promise.allSettled(
      fallbackPool.map((m) => getBasicMovieWithImdbId(m.id))
    );

    curatedMovies = [];
    for (const settled of resolvedFallback) {
      if (settled.status !== "fulfilled" || !settled.value) continue;
      const resolved = settled.value;
      if (seenTmdb.has(resolved.tmdbId) || seenImdb.has(resolved.imdbId)) {
        continue;
      }
      seenTmdb.add(resolved.tmdbId);
      seenImdb.add(resolved.imdbId);

      curatedMovies.push({
        ...resolved,
        imdbRating: null,
        rtScore: null,
        metacriticScore: null,
        curatorReason: `Recommended alongside ${seedDetails.title} based on shared themes and audience overlap.`,
        matchTag: resolved.genres[0] ? `${resolved.genres[0]} Match` : "Similar Pick",
        isSeed: false,
      });

      if (curatedMovies.length >= targetCount) break;
    }
  }

  const enrichedAll = await enrichMoviesWithRatings([
    seedMovieBase,
    ...curatedMovies,
  ]);
  const [seedMovie, ...recommendations] = enrichedAll;

  return {
    seedMovie,
    suggestedListTitle,
    recommendations,
    source,
    model: usedModel,
    warning,
  };
}
