import { generateText, Output, type LanguageModel } from "ai";
import { z } from "zod";
import {
  getBasicMovieWithImdbId,
  getMovieFullDetails,
  getSmartFallbackCandidates,
  resolveCandidateMovie,
  type FallbackSource,
  type TmdbMovieFullDetails,
} from "./tmdb";
import { enrichMoviesWithRatings } from "./ratings";
import { resolveConfiguredAiModel, sanitizeAiError } from "./ai-vault";
import {
  formatYearBoundsLabel,
  isYearWithinBounds,
  normalizeYearBounds,
} from "./year-bounds";
import {
  mediaKey,
  type CuratedMovie,
  type InterviewQAEntry,
  type InterviewResponse,
  type MediaType,
  type RecommendResponse,
} from "./types";

const InterviewSchema = z.object({
  introMessage: z
    .string()
    .describe(
      "A brief, friendly 1-sentence message acknowledging the reference movie and what you are narrowing down."
    ),
  questions: z
    .array(
      z.object({
        id: z.string(),
        question: z
          .string()
          .describe("A sharp, easy-to-answer question tailored to this movie."),
        helperText: z
          .string()
          .describe("Short 5-10 word hint explaining why this matters."),
        allowMultiple: z
          .boolean()
          .describe("Always true so users can pick one or more matching options."),
        options: z
          .array(
            z.object({
              id: z.string(),
              label: z.string().describe("Short clickable option label (2-6 words)."),
              description: z
                .string()
                .describe("Brief 4-8 word clarifying subtext."),
            })
          )
          .min(3)
          .max(5),
      })
    )
    .min(2)
    .max(3),
});

const CuratorResponseSchema = z.object({
  suggestedListTitle: z
    .string()
    .describe("A short, evocative list title (3-6 words) matching the mood."),
  recommendations: z
    .array(
      z.object({
        title: z.string().describe("Exact theatrical release or series title."),
        year: z.number().int().describe("4-digit release or premiere year."),
        mediaType: z
          .enum(["movie", "tv"])
          .optional()
          .describe(
            "Use 'movie' for feature films/documentary films, or 'tv' for documentary series / miniseries."
          ),
        matchTag: z
          .string()
          .describe(
            "Short 2-4 word vibe tag (e.g. 'Courtroom Thriller', 'Investigative Docuseries')."
          ),
        reason: z
          .string()
          .describe(
            "One crisp, spoiler-free sentence explaining how this matches both the reference title and the user's preferences."
          ),
      })
    )
    .describe("Ordered list of similar recommendations, best matches first."),
});

export interface CurateOptions {
  userId: string | null;
  seedTmdbId: number;
  seedMediaType?: MediaType;
  includeDocSeries?: boolean;
  vibePrompt?: string;
  qaHistory?: InterviewQAEntry[];
  refineInstruction?: string;
  currentKeptMovies?: Array<{ title: string; year: string }>;
  count?: number;
  minReleaseYear?: number | null;
  maxReleaseYear?: number | null;
  excludeTmdbIds?: number[];
  excludeKeys?: string[];
  excludeTitles?: string[];
}

function mentionsDocumentary(parts: Array<string | undefined>): boolean {
  return /\b(documentar|docuseries|docu-series|docu\b|non-?fiction)/i.test(
    parts.filter(Boolean).join(" ")
  );
}

function formatSeedContext(seedDetails: TmdbMovieFullDetails): string {
  const typeLabel =
    seedDetails.mediaType === "tv"
      ? seedDetails.isDocumentary
        ? "Reference documentary series"
        : "Reference series"
      : seedDetails.isDocumentary
        ? "Reference documentary film"
        : "Reference movie";
  const episodeInfo =
    seedDetails.mediaType === "tv" &&
    (seedDetails.seasonCount || seedDetails.episodeCount)
      ? `Format: ${seedDetails.seasonCount ?? "?"} season(s), ${seedDetails.episodeCount ?? "?"} episode(s)`
      : null;
  return [
    `${typeLabel}: "${seedDetails.title}" (${seedDetails.releaseYear || "Unknown year"})`,
    episodeInfo,
    seedDetails.directors.length > 0
      ? `${seedDetails.mediaType === "tv" ? "Creator(s)" : "Director(s)"}: ${seedDetails.directors.join(", ")}`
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
  ]
    .filter(Boolean)
    .join("\n");
}

function formatQaHistory(qaHistory?: InterviewQAEntry[]): string {
  if (!qaHistory || qaHistory.length === 0) return "";
  return qaHistory
    .map((entry, idx) => {
      const picks =
        entry.selectedOptions.length > 0
          ? entry.selectedOptions.join(", ")
          : "No preset chosen";
      const note = entry.customNote?.trim()
        ? ` | Custom note: "${entry.customNote.trim()}"`
        : "";
      return `Q${idx + 1}: ${entry.question}\nAnswer: ${picks}${note}`;
    })
    .join("\n\n");
}

function extractJsonPayload(text: string): unknown {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Model response did not contain a valid JSON object.");
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}

async function generateStructuredWithFallback<T>(params: {
  model: LanguageModel | string;
  schema: z.ZodType<T>;
  system: string;
  prompt: string;
  jsonShapeHint: string;
}): Promise<T> {
  try {
    const { output } = await generateText({
      model: params.model,
      output: Output.object({ schema: params.schema }),
      system: params.system,
      prompt: params.prompt,
    });
    if (output) return output;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    const isAuthOrBilling =
      /401|403|unauthorized|invalid.*api.?key|incorrect api key|authentication|quota|billing|credit card|insufficient_quota|rate limit/i.test(
        msg
      );
    if (isAuthOrBilling) {
      throw err;
    }
  }

  // Fallback for OpenAI-compatible / local / reasoning endpoints without json_schema response_format
  const { text } = await generateText({
    model: params.model,
    system: `${params.system}\nReturn ONLY raw JSON (no markdown code fences, no commentary) matching this exact shape:\n${params.jsonShapeHint}`,
    prompt: `${params.prompt}\n\nRespond with a single valid JSON object only.`,
  });

  const parsed = extractJsonPayload(text);
  return params.schema.parse(parsed);
}

export async function generateDiscoveryInterview(opts: {
  userId: string;
  seedTmdbId: number;
  seedMediaType?: MediaType;
  includeDocSeries?: boolean;
  priorQA?: InterviewQAEntry[];
  round?: number;
  minReleaseYear?: number | null;
  maxReleaseYear?: number | null;
}): Promise<InterviewResponse> {
  const aiHandle = await resolveConfiguredAiModel(opts.userId);
  if (aiHandle.state !== "ready") {
    throw new Error("AI_UNCONFIGURED");
  }

  const model: LanguageModel = aiHandle.model;
  const provider: InterviewResponse["provider"] = aiHandle.provider;
  const modelId: string = aiHandle.modelId;
  const apiKeyForRedaction: string = aiHandle.apiKey;

  const seedDetails = await getMovieFullDetails(
    opts.seedTmdbId,
    opts.seedMediaType ?? "movie"
  );
  const isDocMode =
    seedDetails.isDocumentary ||
    seedDetails.mediaType === "tv" ||
    Boolean(opts.includeDocSeries);
  const round = opts.round && opts.round >= 2 ? opts.round : 1;
  const seedContext = formatSeedContext(seedDetails);
  const priorText = formatQaHistory(opts.priorQA);
  const yearBoundsLabel = formatYearBoundsLabel(opts);

  const prompt =
    round === 1
      ? isDocMode
        ? `${seedContext}
${yearBoundsLabel ? `\nRelease-year boundary already selected by the user: ${yearBoundsLabel}.` : ""}

Ask 3 crisp, insightful multi-select questions to nail down exactly what kind of documentaries (feature documentaries and/or documentary series) the user wants next based on "${seedDetails.title}".
- Question 1 should isolate WHICH subject or documentary angle(s) they loved most (e.g., investigative journalism, true crime, biographical portrait, science/nature, sports, history, social issues).
- Question 2 should explore storytelling style (archival deep-dive, fly-on-the-wall verité, interview-driven exposé, dramatic pacing vs. reflective/meditative).
- Question 3 should cover format preference (standalone feature documentaries, bingeable multi-part documentary series / miniseries, or both) and discovery level. Do NOT ask about release year/era since the UI already shows a dedicated release-year boundary picker.
Design every question so picking multiple options makes complete sense (set allowMultiple: true on every question). Keep options super clear, distinct, and fun to click.`
        : `${seedContext}
${yearBoundsLabel ? `\nRelease-year boundary already selected by the user: ${yearBoundsLabel}.` : ""}

Ask 3 crisp, insightful multi-select questions to nail down exactly what kind of movies the user wants next based on "${seedDetails.title}".
- Question 1 should isolate WHICH core appeal(s) of "${seedDetails.title}" they loved most (plot engine, setting, tension style, characters, real-life stakes, etc.).
- Question 2 should explore WHICH adjacent sub-genre(s) or direction(s) they want to lean toward (for example: courtroom/legal thriller, political/bureaucratic suspense, true-story investigation, covert heist/operation, paranoid conspiracy, etc., adapted naturally to "${seedDetails.title}").
- Question 3 should nail down tone, pacing, or discovery level (gritty realism vs. slick momentum, hidden gems vs. acclaimed essentials, emotional weight). Do NOT ask about release year/era since the UI already shows a dedicated release-year boundary picker.
Design every question so picking multiple options makes complete sense (set allowMultiple: true on every question). Keep options super clear, distinct, and fun to click.`
      : `${seedContext}
${yearBoundsLabel ? `\nRelease-year boundary selected by the user: ${yearBoundsLabel}.` : ""}

Previous user answers from earlier rounds:
${priorText}

The user clicked "Ask Follow-Up Questions" to narrow their taste even further. Ask 2 sharper, non-redundant multi-select follow-up questions that build directly on their answers above (for example, narrowing down the exact style of tension, stakes, realism, or moral ambiguity they want) so your final movie picks are uncanny. Design every question so picking multiple options makes complete sense (set allowMultiple: true on every question).`;

  try {
    const output = await generateStructuredWithFallback({
      model,
      schema: InterviewSchema,
      system: [
        "You are Cinephind, an attentive cinema curator guiding a movie lover to their ideal watchlist.",
        "Always tailor every question and option specifically to the reference movie and the user's prior answers.",
        "Avoid generic filler; make options vivid and meaningfully different.",
      ].join(" "),
      prompt,
      jsonShapeHint: JSON.stringify({
        introMessage: "1-sentence tailored intro",
        questions: [
          {
            id: "q1",
            question: "Question text",
            helperText: "Short 5-10 word hint",
            allowMultiple: true,
            options: [
              { id: "opt1", label: "Short label", description: "4-8 word subtext" },
              { id: "opt2", label: "Short label", description: "4-8 word subtext" },
              { id: "opt3", label: "Short label", description: "4-8 word subtext" },
            ],
          },
        ],
      }),
    });

    if (!output || output.questions.length === 0) {
      throw new Error("AI did not return discovery questions.");
    }

    return {
      round,
      introMessage: output.introMessage,
      questions: output.questions.map((q) => ({ ...q, allowMultiple: true })),
      provider,
      model: modelId,
    };
  } catch (err) {
    const msg = sanitizeAiError(
      err instanceof Error ? err.message : "Failed to start AI interview",
      apiKeyForRedaction
    );
    throw new Error(msg);
  }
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
  const targetCount = Math.min(Math.max(opts.count ?? 12, 1), 20);
  const { minYear, maxYear } = normalizeYearBounds(opts);
  const yearBounds = { minReleaseYear: minYear, maxReleaseYear: maxYear };
  const yearBoundsLabel = formatYearBoundsLabel(yearBounds);
  const candidateAsk = yearBoundsLabel ? targetCount + 10 : targetCount + 5;
  const excludeTitles = (opts.excludeTitles ?? []).filter(Boolean);

  const aiHandle = await resolveConfiguredAiModel(opts.userId);
  const seedDetails = await getMovieFullDetails(
    opts.seedTmdbId,
    opts.seedMediaType ?? "movie"
  );
  const isDocMode =
    seedDetails.isDocumentary ||
    seedDetails.mediaType === "tv" ||
    Boolean(opts.includeDocSeries) ||
    mentionsDocumentary([
      opts.vibePrompt,
      opts.refineInstruction,
      ...(opts.qaHistory ?? []).flatMap((q) => [
        ...q.selectedOptions,
        q.customNote ?? "",
      ]),
    ]);

  const excludeKeySet = new Set<string>([
    mediaKey(seedDetails),
    ...(opts.excludeKeys ?? []),
    ...(opts.excludeTmdbIds ?? []).map((id) =>
      mediaKey({ tmdbId: id, mediaType: "movie" })
    ),
  ]);

  const seedMovieBase: CuratedMovie = {
    tmdbId: seedDetails.tmdbId,
    mediaType: seedDetails.mediaType,
    seasonCount: seedDetails.seasonCount,
    episodeCount: seedDetails.episodeCount,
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
    curatorReason:
      seedDetails.mediaType === "tv"
        ? "The seed documentary series inspiring this curated list."
        : "The seed movie inspiring this curated list.",
    matchTag: seedDetails.mediaType === "tv" ? "Seed Doc Series" : "Seed Movie",
    isSeed: true,
  };

  let usedModel: string | null = null;
  let source: "ai" | "tmdb-fallback" = "ai";
  let warning: string | undefined;
  let suggestedListTitle = `If You Loved ${seedDetails.title}`;
  let curatedMovies: CuratedMovie[] = [];

  if (aiHandle.state === "ready") {
    const model: LanguageModel = aiHandle.model;
    usedModel = `${aiHandle.label} (${aiHandle.modelId})`;
    const apiKeyForRedaction = aiHandle.apiKey;

    try {
      const qaText = formatQaHistory(opts.qaHistory);
      const keptText =
        opts.currentKeptMovies && opts.currentKeptMovies.length > 0
          ? `Movies the user already likes and kept in their list: ${opts.currentKeptMovies
              .map((m) => `${m.title} (${m.year})`)
              .join(", ")}`
          : null;

      const contextLines = [
        formatSeedContext(seedDetails),
        yearBoundsLabel
          ? `\nSTRICT RELEASE YEAR BOUNDARY: Every recommended movie MUST be released ${yearBoundsLabel}. Do NOT include any film released outside this range.`
          : null,
        qaText ? `\nUser's guided discovery answers:\n${qaText}` : null,
        opts.vibePrompt?.trim()
          ? `\nUser's extra direction / vibe: "${opts.vibePrompt.trim()}"`
          : null,
        keptText ? `\n${keptText}` : null,
        opts.refineInstruction?.trim()
          ? `\nRefinement request for this new pass: "${opts.refineInstruction.trim()}"`
          : null,
        excludeTitles.length > 0
          ? `\nDo NOT recommend the seed movie or any of these already-listed films: ${excludeTitles.join(", ")}`
          : `\nDo NOT recommend "${seedDetails.title}" itself.`,
      ]
        .filter(Boolean)
        .join("\n");

      const output = await generateStructuredWithFallback({
        model,
        schema: CuratorResponseSchema,
        system: [
          "You are an expert cinema and documentary curator creating hyper-targeted watchlist recommendations.",
          "Honor the user's guided discovery answers and refinement notes above everything else—if they leaned toward courtroom thrillers, espionage, slow-burn procedurals, or a specific documentary angle, weight your picks strongly in that exact direction.",
          isDocMode
            ? "For documentaries, recommend BOTH feature documentary films (mediaType: 'movie') AND documentary series / miniseries (mediaType: 'tv') whenever a docuseries genuinely matches what the user is looking for. Only recommend real, released documentaries and docuseries (no scripted fiction TV shows)."
            : "Only recommend real, released feature films (mediaType: 'movie'; no TV series, no shorts, no unreleased movies).",
          yearBoundsLabel
            ? `Strictly obey the release-year boundary (${yearBoundsLabel}); never recommend titles older or newer than allowed.`
            : null,
          "Keep each curator reason to ONE vivid, spoiler-free sentence linking it to both the reference title and the user's preferences.",
        ]
          .filter(Boolean)
          .join(" "),
        prompt: `${contextLines}\n\nRecommend exactly ${candidateAsk} distinct ${isDocMode ? "documentary films and/or documentary series (set mediaType to 'movie' or 'tv' for each)" : "feature films"} ordered from strongest match to most adventurous pick. Also propose a crisp, evocative list title (3-6 words) reflecting their chosen angle.`,
        jsonShapeHint: JSON.stringify({
          suggestedListTitle: "Evocative 3-6 Word List Title",
          recommendations: [
            {
              title: "Exact Title",
              year: 2012,
              mediaType: isDocMode ? "tv" : "movie",
              matchTag: isDocMode ? "Investigative Docuseries" : "Courtroom Thriller",
              reason: "One crisp, spoiler-free sentence linking to the reference title and preferences.",
            },
          ],
        }),
      });

      if (output?.suggestedListTitle?.trim()) {
        suggestedListTitle = output.suggestedListTitle.trim();
      }

      const aiCandidates = output?.recommendations ?? [];
      const resolvedResults = await Promise.allSettled(
        aiCandidates.map((rec) =>
          resolveCandidateMovie(rec.title, rec.year, {
            preferredMediaType: rec.mediaType,
            allowDocSeries: isDocMode,
          })
        )
      );

      const seenImdb = new Set<string>(
        seedDetails.imdbId ? [seedDetails.imdbId] : []
      );
      const seenKeys = new Set<string>(excludeKeySet);

      for (let i = 0; i < aiCandidates.length; i++) {
        const rec = aiCandidates[i];
        const settled = resolvedResults[i];
        if (settled.status !== "fulfilled" || !settled.value) continue;

        const resolved = settled.value;
        const key = mediaKey(resolved);
        if (seenKeys.has(key) || seenImdb.has(resolved.imdbId)) {
          continue;
        }
        if (!isYearWithinBounds(resolved.releaseYear, yearBounds)) {
          continue;
        }

        seenKeys.add(key);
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

      if (curatedMovies.length === 0) {
        throw new Error(
          "AI did not return any new TMDB-verified movies matching your filters"
        );
      }
    } catch (err) {
      const rawMsg = sanitizeAiError(
        err instanceof Error ? err.message : "",
        apiKeyForRedaction
      );
      throw new Error(
        `Connected AI (${aiHandle.label} · ${aiHandle.modelId}) failed: ${rawMsg || "Unknown error"}`
      );
    }
  } else {
    // Free TMDB Smart Engine for guests or signed-in users without a connected AI key
    source = "tmdb-fallback";
    usedModel = null;
    warning = opts.userId
      ? "Using Cinephind Smart Engine (TMDB signals + critic scores). Connect your own AI key in the top bar to unlock Guided AI Discovery & deeper curation."
      : "Using Cinephind Smart Engine (free, no key needed). Sign in and connect your own AI key to save lists, sync to Nuvio, and unlock Guided AI Discovery.";

    const smartCandidates = await getSmartFallbackCandidates(
      seedDetails,
      excludeKeySet,
      candidateAsk,
      [
        opts.vibePrompt,
        opts.refineInstruction,
        ...(opts.qaHistory ?? []).flatMap((q) => [
          ...q.selectedOptions,
          q.customNote ?? "",
        ]),
      ]
        .filter(Boolean)
        .join(" "),
      yearBounds,
      { includeDocSeries: isDocMode }
    );

    const resolvedFallback = await Promise.allSettled(
      smartCandidates.map((c) => getBasicMovieWithImdbId(c.tmdbId, c.mediaType))
    );

    const seenKeys = new Set<string>(excludeKeySet);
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
      const key = mediaKey(resolved);
      if (seenKeys.has(key) || seenImdb.has(resolved.imdbId)) {
        continue;
      }
      if (!isYearWithinBounds(resolved.releaseYear, yearBounds)) {
        continue;
      }
      seenKeys.add(key);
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
        curatorReason:
          resolved.mediaType === "tv" && !curatorReason.toLowerCase().includes("series")
            ? `${curatorReason.replace(/\.$/, "")} (documentary series).`
            : curatorReason,
        matchTag:
          resolved.mediaType === "tv" && !matchTag.toLowerCase().includes("series")
            ? "Doc Series"
            : matchTag,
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
