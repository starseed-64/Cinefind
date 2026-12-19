import { generateText, Output } from "ai";
import { z } from "zod";
import {
  getBasicMovieWithImdbId,
  getMovieFullDetails,
  getSmartFallbackCandidates,
  resolveCandidateMovie,
  type FallbackSource,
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
        year: z.number().int().describe("4-digit theatrical release year."),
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

function buildSmartMetadata(
  sources: FallbackSource[],
  sharedGenreNames: string[],
  seedTitle: string,
  directorName?: string
): { matchTag: string; curatorReason: string } {
  const hasDirector = sources.includes("director") && Boolean(directorName);
  const hasKeyword = sources.includes("keyword");
  const hasRec = sources.includes("rec");
  const genreLabel = sharedGenreNames.slice(0, 2).join(" & ");

  if (hasDirector && directorName) {
    return {
      matchTag: "Same Director",
      curatorReason: `Directed by ${directorName} — carries over ${seedTitle}'s filmmaking craft and tension.`,
    };
  }
  if (hasRec && hasKeyword && genreLabel) {
    return {
      matchTag: `${sharedGenreNames[0]} Match`,
      curatorReason: `Strong overlap with ${seedTitle}'s core themes, ${genreLabel.toLowerCase()} tone, and audience acclaim.`,
    };
  }
  if (hasKeyword && genreLabel) {
    return {
      matchTag: "Thematic Match",
      curatorReason: `Shares ${seedTitle}'s key plot motifs and ${genreLabel.toLowerCase()} atmosphere.`,
    };
  }
  if (hasRec && genreLabel) {
    return {
      matchTag: "Fan Favorite Match",
      curatorReason: `Frequently paired with ${seedTitle} by viewers who loved its ${genreLabel.toLowerCase()} style.`,
    };
  }
  return {
    matchTag: sharedGenreNames[0] ? `${sharedGenreNames[0]} Pick` : "Acclaimed Pick",
    curatorReason: `Highly rated ${genreLabel ? `${genreLabel.toLowerCase()} ` : ""}companion pick echoing ${seedTitle}'s mood.`,
  };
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
    const rawMsg = err instanceof Error ? err.message : "";
    const needsGatewayCredit =
      /credit card|ai gateway credit|insufficient credits|gateway/i.test(rawMsg);

    warning = needsGatewayCredit
      ? "Using Cinephind Smart Engine (TMDB signals + critic scores). Activate free credits in Vercel AI Gateway to unlock AI mood & theme curation."
      : rawMsg
        ? `Using Cinephind Smart Engine (AI curator unavailable: ${rawMsg.slice(0, 100)}).`
        : "Using Cinephind Smart Engine (TMDB signals + critic scores).";

    const smartCandidates = await getSmartFallbackCandidates(
      seedDetails,
      excludeTmdbSet,
      candidateAsk,
      opts.vibePrompt
    );

    const resolvedFallback = await Promise.allSettled(
      smartCandidates.map((c) => getBasicMovieWithImdbId(c.tmdbId))
    );

    const seenTmdb = new Set<number>(excludeTmdbSet);
    const seenImdb = new Set<string>(
      seedDetails.imdbId ? [seedDetails.imdbId] : []
    );
    const seedGenreNameSet = new Set(seedDetails.genres);

    curatedMovies = [];
    for (let i = 0; i < smartCandidates.length; i++) {
      const candidate = smartCandidates[i];
      const settled = resolvedFallback[i];
      if (settled.status !== "fulfilled" || !settled.value) continue;
      const resolved = settled.value;
      if (seenTmdb.has(resolved.tmdbId) || seenImdb.has(resolved.imdbId)) {
        continue;
      }
      seenTmdb.add(resolved.tmdbId);
      seenImdb.add(resolved.imdbId);

      const sharedGenreNames = resolved.genres.filter((g) =>
        seedGenreNameSet.has(g)
      );
      const { matchTag, curatorReason } = buildSmartMetadata(
        candidate.sources,
        sharedGenreNames,
        seedDetails.title,
        seedDetails.directors[0]
      );

      curatedMovies.push({
        ...resolved,
        imdbRating: null,
        rtScore: null,
        metacriticScore: null,
        curatorReason,
        matchTag,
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
