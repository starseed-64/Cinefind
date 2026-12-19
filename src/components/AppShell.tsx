"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Film,
  GripVertical,
  KeyRound,
  Library,
  Loader2,
  LogIn,
  LogOut,
  MessageSquare,
  Plus,
  RotateCcw,
  Send,
  Settings2,
  Sparkles,
  Star,
  Wand2,
  X,
} from "lucide-react";
import {
  mediaKey,
  type AiVaultPublicStatus,
  type AppSettings,
  type AuthUserSummary,
  type CuratedMovie,
  type InterviewQAEntry,
  type InterviewResponse,
  type MediaType,
  type MovieListDetail,
  type MovieListSummary,
  type RecommendResponse,
  type TmdbSearchMovie,
} from "@/lib/types";
import { MovieSearchBox } from "./MovieSearchBox";
import { RatingBadges } from "./RatingBadges";
import { MdblistPushModal } from "./MdblistPushModal";
import { MyListsView } from "./MyListsView";
import { NuvioSetupView } from "./NuvioSetupView";
import { AiVaultModal } from "./AiVaultModal";
import { GuidedInterviewPanel } from "./GuidedInterviewPanel";
import { getPresetMeta } from "@/lib/ai-providers";
import {
  ERA_PRESETS,
  MAX_ALLOWED_YEAR,
  MIN_ALLOWED_YEAR,
  isYearWithinBounds,
  matchEraPresetId,
} from "@/lib/year-bounds";
import {
  insertReplacementAtRemovedMovie,
  pickReplacementFromQueue,
  revertRemovalTransition,
  type RemovalRecord,
} from "@/lib/list-replacements";

function formatSeriesMeta(item: {
  mediaType?: MediaType;
  seasonCount?: number | null;
  episodeCount?: number | null;
  runtimeMinutes?: number | null;
}): string {
  if (item.mediaType === "tv") {
    const parts: string[] = [];
    if (item.seasonCount) {
      parts.push(`${item.seasonCount} ${item.seasonCount === 1 ? "Season" : "Seasons"}`);
    }
    if (item.episodeCount) {
      parts.push(`${item.episodeCount} Eps`);
    }
    if (parts.length > 0) return ` · ${parts.join(" · ")}`;
    if (item.runtimeMinutes) return ` · ${item.runtimeMinutes}m/ep`;
    return "";
  }
  return item.runtimeMinutes ? ` · ${item.runtimeMinutes}m` : "";
}

type Tab = "curate" | "lists" | "setup";

const FALLBACK_STARTER_MOVIES: Array<{ tmdbId: number; title: string; year: string }> = [
  { tmdbId: 27205, title: "Inception", year: "2010" },
  { tmdbId: 146233, title: "Prisoners", year: "2013" },
  { tmdbId: 335984, title: "Blade Runner 2049", year: "2017" },
  { tmdbId: 496243, title: "Parasite", year: "2019" },
  { tmdbId: 329865, title: "Arrival", year: "2016" },
];

interface AppShellProps {
  initialUser: AuthUserSummary | null;
  initialSettings: AppSettings | null;
  initialLists: MovieListSummary[];
  initialAiStatus?: AiVaultPublicStatus | null;
  starterMovies?: TmdbSearchMovie[];
}

export function AppShell({
  initialUser,
  initialSettings,
  initialLists,
  initialAiStatus = null,
  starterMovies = [],
}: AppShellProps) {
  const currentUser = initialUser;
  const [activeTab, setActiveTab] = useState<Tab>("curate");
  const [settings, setSettings] = useState<AppSettings | null>(initialSettings);
  const [savedLists, setSavedLists] = useState<MovieListSummary[]>(initialLists);
  const [aiStatus, setAiStatus] = useState<AiVaultPublicStatus | null>(
    initialAiStatus
  );
  const [showAiVault, setShowAiVault] = useState(false);

  // Seed & curation parameters
  const [selectedSeed, setSelectedSeed] = useState<TmdbSearchMovie | null>(null);
  const [seedDetails, setSeedDetails] = useState<CuratedMovie | null>(null);
  const [vibePrompt, setVibePrompt] = useState("");
  const [requestedCount, setRequestedCount] = useState<8 | 12 | 16>(12);
  const [minReleaseYear, setMinReleaseYear] = useState<number | null>(null);
  const [maxReleaseYear, setMaxReleaseYear] = useState<number | null>(null);
  const [showCustomEraInputs, setShowCustomEraInputs] = useState(false);
  const [includeDocSeries, setIncludeDocSeries] = useState(false);
  const [curating, setCurating] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // Guided AI Interview state
  const [interview, setInterview] = useState<InterviewResponse | null>(null);
  const [qaHistory, setQaHistory] = useState<InterviewQAEntry[]>([]);
  const [loadingInterview, setLoadingInterview] = useState(false);
  const [loadingFollowUp, setLoadingFollowUp] = useState(false);

  // Draft review & refinement state
  const [editingListId, setEditingListId] = useState<string | null>(null);
  const [refinePrompt, setRefinePrompt] = useState("");
  const [refining, setRefining] = useState(false);
  const [recommendations, setRecommendations] = useState<CuratedMovie[]>([]);
  const [removedIds, setRemovedIds] = useState<Set<string>>(new Set());
  const [replacementQueue, setReplacementQueue] = useState<CuratedMovie[]>([]);
  const [removalHistory, setRemovalHistory] = useState<RemovalRecord[]>([]);
  const [recentlyReplacedIds, setRecentlyReplacedIds] = useState<Set<string>>(
    new Set()
  );
  const [replacementNotice, setReplacementNotice] = useState<string | null>(
    null
  );
  const [includeSeed, setIncludeSeed] = useState(false);

  const sessionVersionRef = useRef(0);
  const cancelledSwapIdsRef = useRef<Set<string>>(new Set());
  const swapSeqRef = useRef(0);
  const topUpInFlightRef = useRef(false);
  const recommendationsRef = useRef<CuratedMovie[]>([]);
  const removedIdsRef = useRef<Set<string>>(new Set());
  const replacementQueueRef = useRef<CuratedMovie[]>([]);
  const removalHistoryRef = useRef<RemovalRecord[]>([]);

  useEffect(() => {
    recommendationsRef.current = recommendations;
  }, [recommendations]);

  useEffect(() => {
    removedIdsRef.current = removedIds;
  }, [removedIds]);

  useEffect(() => {
    replacementQueueRef.current = replacementQueue;
  }, [replacementQueue]);

  useEffect(() => {
    removalHistoryRef.current = removalHistory;
  }, [removalHistory]);

  function updateYearBounds(nextMin: number | null, nextMax: number | null) {
    setMinReleaseYear(nextMin);
    setMaxReleaseYear(nextMax);
    replacementQueueRef.current = [];
    setReplacementQueue([]);
  }

  function resetReplacementState() {
    sessionVersionRef.current += 1;
    cancelledSwapIdsRef.current = new Set();
    topUpInFlightRef.current = false;
    replacementQueueRef.current = [];
    removalHistoryRef.current = [];
    setReplacementQueue([]);
    setRemovalHistory([]);
    setRecentlyReplacedIds(new Set());
    setReplacementNotice(null);
  }
  const [listTitle, setListTitle] = useState("");
  const [listDescription, setListDescription] = useState("");
  const [sourceInfo, setSourceInfo] = useState<{
    source: "ai" | "tmdb-fallback";
    model: string | null;
    warning?: string;
  } | null>(null);

  // Drag & drop state
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // Manual add drawer
  const [showAddDrawer, setShowAddDrawer] = useState(false);
  const [addingManual, setAddingManual] = useState(false);

  // Publish / feedback state
  const [savingList, setSavingList] = useState(false);
  const [publishedList, setPublishedList] = useState<MovieListDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedQuick, setCopiedQuick] = useState(false);

  // MDBList modal state
  const [pushModalData, setPushModalData] = useState<{
    listId?: string;
    listTitle: string;
    movies: Array<{ imdbId: string; tmdbId: number; mediaType?: MediaType }>;
  } | null>(null);

  const refreshLists = useCallback(async () => {
    try {
      const res = await fetch("/api/lists", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { lists?: MovieListSummary[] };
      setSavedLists(data.lists ?? []);
    } catch {
      // silent refresh failure
    }
  }, []);

  const refreshSettings = useCallback(async () => {
    try {
      const res = await fetch("/api/settings", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { settings?: AppSettings };
      if (data.settings) setSettings(data.settings);
    } catch {
      // silent refresh failure
    }
  }, []);

  useEffect(() => {
    if (!currentUser || initialSettings) return;
    let cancelled = false;
    fetch("/api/settings", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { settings?: AppSettings } | null) => {
        if (!cancelled && data?.settings) setSettings(data.settings);
      })
      .catch(() => {
        // silent refresh failure
      });
    return () => {
      cancelled = true;
    };
  }, [currentUser, initialSettings]);

  function openAiVaultOrSignIn() {
    if (!currentUser) {
      window.location.assign("/login");
      return;
    }
    setShowAiVault(true);
  }

  const keptMovies = useMemo(() => {
    const activeRecs = recommendations.filter((m) => !removedIds.has(mediaKey(m)));
    if (includeSeed && seedDetails && seedDetails.imdbId.startsWith("tt")) {
      const seedKey = mediaKey(seedDetails);
      return [
        { ...seedDetails, isSeed: true },
        ...activeRecs.filter((m) => mediaKey(m) !== seedKey),
      ];
    }
    return activeRecs;
  }, [includeSeed, seedDetails, recommendations, removedIds]);

  const removedMovies = useMemo(
    () => recommendations.filter((m) => removedIds.has(mediaKey(m))),
    [recommendations, removedIds]
  );

  async function selectSeedMovie(movie: TmdbSearchMovie) {
    setSelectedSeed(movie);
    setSeedDetails(null);
    setIncludeDocSeries(Boolean(movie.isDocumentary || movie.mediaType === "tv"));
    setRecommendations([]);
    setRemovedIds(new Set());
    resetReplacementState();
    setPublishedList(null);
    setSourceInfo(null);
    setError(null);
    setInterview(null);
    setQaHistory([]);
    setEditingListId(null);
    setRefinePrompt("");
    setListTitle(`If You Loved ${movie.title}`);
    setListDescription("");
    setIncludeSeed(false);
    setShowAddDrawer(false);
  }

  async function selectStarter(starter: {
    tmdbId: number;
    title: string;
    year: string;
  }) {
    setError(null);
    try {
      const res = await fetch(
        `/api/movies/search?q=${encodeURIComponent(starter.title)}`
      );
      if (!res.ok) throw new Error("Lookup failed");
      const data = (await res.json()) as { results?: TmdbSearchMovie[] };
      const exact =
        data.results?.find((m) => m.tmdbId === starter.tmdbId) ??
        data.results?.[0];
      if (exact) {
        selectSeedMovie(exact);
        return;
      }
    } catch {
      // Fall through to minimal stub
    }
    selectSeedMovie({
      tmdbId: starter.tmdbId,
      title: starter.title,
      originalTitle: starter.title,
      releaseYear: starter.year,
      posterUrl: null,
      backdropUrl: null,
      overview: "",
      tmdbRating: null,
      voteCount: 0,
    });
  }

  async function handleStartInterview(
    round = 1,
    accumulatedAnswers: InterviewQAEntry[] = []
  ) {
    if (!selectedSeed) return;
    if (round === 1) {
      setLoadingInterview(true);
      setQaHistory([]);
    } else {
      setLoadingFollowUp(true);
      setQaHistory(accumulatedAnswers);
    }
    setError(null);

    try {
      const res = await fetch("/api/ai/interview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seedTmdbId: selectedSeed.tmdbId,
          seedMediaType: selectedSeed.mediaType ?? "movie",
          includeDocSeries,
          round,
          minReleaseYear,
          maxReleaseYear,
          priorQA: accumulatedAnswers.length > 0 ? accumulatedAnswers : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === "AUTH_REQUIRED") {
          window.location.assign("/login");
          return;
        }
        if (data.code === "AI_UNCONFIGURED") {
          openAiVaultOrSignIn();
        }
        throw new Error(data.error || "Failed to start AI interview");
      }
      setInterview(data as InterviewResponse);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not generate AI questions"
      );
    } finally {
      setLoadingInterview(false);
      setLoadingFollowUp(false);
    }
  }

  async function handleCurate(finalAnswers?: InterviewQAEntry[]) {
    if (!selectedSeed) return;
    setCurating(true);
    setError(null);
    setPublishedList(null);
    setSourceInfo(null);
    setRecommendations([]);
    setRemovedIds(new Set());
    resetReplacementState();
    if (finalAnswers) {
      setQaHistory(finalAnswers);
    }
    setInterview(null);

    try {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seedTmdbId: selectedSeed.tmdbId,
          seedMediaType: selectedSeed.mediaType ?? "movie",
          includeDocSeries,
          vibePrompt: vibePrompt.trim() || undefined,
          qaHistory: finalAnswers ?? (qaHistory.length > 0 ? qaHistory : undefined),
          count: requestedCount,
          minReleaseYear,
          maxReleaseYear,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === "AI_LOCKED") {
          setShowAiVault(true);
        }
        throw new Error(data.error || "Failed to generate recommendations");
      }

      const payload = data as RecommendResponse;
      setSeedDetails(payload.seedMovie);
      setRecommendations(payload.recommendations);
      setListTitle(payload.suggestedListTitle);
      const seedIsDoc =
        payload.seedMovie.mediaType === "tv" ||
        payload.seedMovie.genres.some((g) => g.toLowerCase() === "documentary");
      setListDescription(
        vibePrompt.trim()
          ? `Curated from ${payload.seedMovie.title} — ${vibePrompt.trim()}`
          : `Curated similar ${seedIsDoc ? "documentaries" : "movies"} inspired by ${payload.seedMovie.title} (${payload.seedMovie.releaseYear}).`
      );
      setSourceInfo({
        source: payload.source,
        model: payload.model,
        warning: payload.warning,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not curate recommendations"
      );
    } finally {
      setCurating(false);
    }
  }

  async function handleRefineWithAi() {
    if (!selectedSeed || !refinePrompt.trim()) return;
    setRefining(true);
    setError(null);
    setPublishedList(null);

    try {
      const activeKept = recommendations.filter((m) => !removedIds.has(mediaKey(m)));
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seedTmdbId: selectedSeed.tmdbId,
          seedMediaType: selectedSeed.mediaType ?? "movie",
          includeDocSeries,
          vibePrompt: vibePrompt.trim() || undefined,
          qaHistory: qaHistory.length > 0 ? qaHistory : undefined,
          refineInstruction: refinePrompt.trim(),
          currentKeptMovies: activeKept.map((m) => ({
            title: m.title,
            year: m.releaseYear,
          })),
          count: requestedCount,
          minReleaseYear,
          maxReleaseYear,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === "AI_LOCKED") setShowAiVault(true);
        throw new Error(data.error || "Failed to refine recommendations");
      }

      const payload = data as RecommendResponse;
      setSeedDetails(payload.seedMovie);
      setRecommendations(payload.recommendations);
      setRemovedIds(new Set());
      resetReplacementState();
      if (payload.suggestedListTitle) {
        setListTitle(payload.suggestedListTitle);
      }
      setSourceInfo({
        source: payload.source,
        model: payload.model,
        warning: payload.warning,
      });
      setRefinePrompt("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not refine list"
      );
    } finally {
      setRefining(false);
    }
  }

  async function handleGenerateMore() {
    if (!selectedSeed) return;
    setLoadingMore(true);
    setError(null);
    try {
      const excludeKeys = recommendations.map((m) => mediaKey(m));
      const excludeTitles = [
        selectedSeed.title,
        ...recommendations.map((m) => m.title),
      ];

      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seedTmdbId: selectedSeed.tmdbId,
          seedMediaType: selectedSeed.mediaType ?? "movie",
          includeDocSeries,
          vibePrompt: vibePrompt.trim() || undefined,
          qaHistory: qaHistory.length > 0 ? qaHistory : undefined,
          count: 8,
          minReleaseYear,
          maxReleaseYear,
          excludeKeys,
          excludeTitles,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === "AI_LOCKED") setShowAiVault(true);
        throw new Error(data.error || "Failed to fetch more picks");
      }

      const payload = data as RecommendResponse;
      const seedKey = mediaKey(selectedSeed);
      const existingKeys = new Set(recommendations.map((m) => mediaKey(m)));
      const fresh = payload.recommendations.filter((m) => {
        const key = mediaKey(m);
        return !existingKeys.has(key) && key !== seedKey;
      });
      setRecommendations((prev) => [...prev, ...fresh]);
      if (payload.warning) {
        setSourceInfo({
          source: payload.source,
          model: payload.model,
          warning: payload.warning,
        });
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load more movies"
      );
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleManualAdd(movie: TmdbSearchMovie) {
    const key = mediaKey(movie);
    if (
      recommendations.some((m) => mediaKey(m) === key) ||
      (includeSeed && seedDetails && mediaKey(seedDetails) === key)
    ) {
      setRemovedIds((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
      return;
    }

    setAddingManual(true);
    setError(null);
    try {
      const res = await fetch("/api/movies/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tmdbId: movie.tmdbId,
          mediaType: movie.mediaType ?? "movie",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not add movie");
      setRecommendations((prev) => [data.movie as CuratedMovie, ...prev]);
      setShowAddDrawer(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add movie");
    } finally {
      setAddingManual(false);
    }
  }

  async function fetchFreshReplacements(opts: {
    capturedVersion: number;
    seedMovieId: number;
    seedMediaType: MediaType;
    seedTitle: string;
    activeKept: CuratedMovie[];
    excludeKeys: string[];
    excludeTitles: string[];
  }): Promise<CuratedMovie[]> {
    const res = await fetch("/api/recommend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        seedTmdbId: opts.seedMovieId,
        seedMediaType: opts.seedMediaType,
        includeDocSeries,
        vibePrompt: vibePrompt.trim() || undefined,
        qaHistory: qaHistory.length > 0 ? qaHistory : undefined,
        currentKeptMovies: opts.activeKept.map((m) => ({
          title: m.title,
          year: m.releaseYear,
        })),
        count: 4,
        minReleaseYear,
        maxReleaseYear,
        excludeKeys: opts.excludeKeys,
        excludeTitles: opts.excludeTitles,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (data.code === "AI_LOCKED") setShowAiVault(true);
      throw new Error(data.error || "Could not propose a replacement");
    }

    if (sessionVersionRef.current !== opts.capturedVersion) {
      return [];
    }

    const payload = data as RecommendResponse;
    if (payload.warning) {
      setSourceInfo({
        source: payload.source,
        model: payload.model,
        warning: payload.warning,
      });
    }

    const knownKeys = new Set<string>([
      mediaKey({ tmdbId: opts.seedMovieId, mediaType: opts.seedMediaType }),
      ...recommendationsRef.current.map((m) => mediaKey(m)),
      ...removedIdsRef.current,
    ]);
    const bounds = { minReleaseYear, maxReleaseYear };
    return payload.recommendations.filter(
      (m) =>
        !knownKeys.has(mediaKey(m)) &&
        isYearWithinBounds(m.releaseYear, bounds)
    );
  }

  function appendToReplacementQueue(extras: CuratedMovie[]) {
    if (extras.length === 0) return;
    setReplacementQueue((prev) => {
      const seen = new Set<string>([
        ...prev.map((m) => mediaKey(m)),
        ...recommendationsRef.current.map((m) => mediaKey(m)),
        ...removedIdsRef.current,
      ]);
      const additions = extras.filter((m) => {
        const key = mediaKey(m);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      const next = [...prev, ...additions];
      replacementQueueRef.current = next;
      return next;
    });
  }

  async function handleTopUpReplacementQueue(capturedVersion: number) {
    if (!selectedSeed || topUpInFlightRef.current) return;
    topUpInFlightRef.current = true;
    try {
      const currentRecs = recommendationsRef.current;
      const currentRemoved = removedIdsRef.current;
      const currentQueue = replacementQueueRef.current;
      const excludeKeys = Array.from(
        new Set([
          mediaKey(selectedSeed),
          ...(seedDetails ? [mediaKey(seedDetails)] : []),
          ...currentRecs.map((m) => mediaKey(m)),
          ...currentRemoved,
          ...currentQueue.map((m) => mediaKey(m)),
        ])
      );
      const excludeTitles = Array.from(
        new Set([
          selectedSeed.title,
          ...(seedDetails ? [seedDetails.title] : []),
          ...currentRecs.map((m) => m.title),
          ...currentQueue.map((m) => m.title),
        ])
      );
      const activeKept = currentRecs.filter((m) => !currentRemoved.has(mediaKey(m)));
      const fresh = await fetchFreshReplacements({
        capturedVersion,
        seedMovieId: selectedSeed.tmdbId,
        seedMediaType: selectedSeed.mediaType ?? "movie",
        seedTitle: selectedSeed.title,
        activeKept,
        excludeKeys,
        excludeTitles,
      });
      if (sessionVersionRef.current === capturedVersion && fresh.length > 0) {
        appendToReplacementQueue(fresh);
      }
    } catch {
      // Background top-up is best-effort only.
    } finally {
      if (sessionVersionRef.current === capturedVersion) {
        topUpInFlightRef.current = false;
      }
    }
  }

  async function handleDeleteAndReplace(
    movie: CuratedMovie,
    originalActiveIndex: number
  ) {
    const movieKey = mediaKey(movie);
    if (!selectedSeed) {
      setRemovedIds((prev) => {
        const next = new Set(prev);
        next.add(movieKey);
        removedIdsRef.current = next;
        return next;
      });
      return;
    }

    const capturedVersion = sessionVersionRef.current;
    const swapId = `swap-${++swapSeqRef.current}`;
    const currentRecs = recommendationsRef.current;
    const nextRemoved = new Set(removedIdsRef.current);
    nextRemoved.add(movieKey);
    removedIdsRef.current = nextRemoved;
    setRemovedIds(nextRemoved);
    setReplacementNotice(null);

    const excludedForQueue = new Set<string>([
      mediaKey(selectedSeed),
      ...(seedDetails ? [mediaKey(seedDetails)] : []),
      ...currentRecs.map((m) => mediaKey(m)),
      ...nextRemoved,
    ]);

    const { picked, remainingQueue } = pickReplacementFromQueue(
      replacementQueueRef.current,
      excludedForQueue,
      { minReleaseYear, maxReleaseYear }
    );

    if (picked) {
      const pickedKey = mediaKey(picked);
      replacementQueueRef.current = remainingQueue;
      setReplacementQueue(remainingQueue);

      const nextRecs = insertReplacementAtRemovedMovie(
        recommendationsRef.current,
        movieKey,
        picked
      );
      recommendationsRef.current = nextRecs;
      setRecommendations(nextRecs);

      setRecentlyReplacedIds((prev) => {
        const next = new Set(prev);
        next.add(pickedKey);
        return next;
      });

      const record: RemovalRecord = {
        id: swapId,
        removedMovie: movie,
        originalActiveIndex,
        replacementKey: pickedKey,
        replacementTitle: picked.title,
        status: "replaced",
      };
      const nextHistory = [...removalHistoryRef.current, record];
      removalHistoryRef.current = nextHistory;
      setRemovalHistory(nextHistory);

      if (remainingQueue.length <= 1) {
        void handleTopUpReplacementQueue(capturedVersion);
      }
      return;
    }

    const pendingRecord: RemovalRecord = {
      id: swapId,
      removedMovie: movie,
      originalActiveIndex,
      replacementKey: null,
      replacementTitle: null,
      status: "replacing",
    };
    const nextHistory = [...removalHistoryRef.current, pendingRecord];
    removalHistoryRef.current = nextHistory;
    setRemovalHistory(nextHistory);

    const excludeKeys = Array.from(
      new Set([
        mediaKey(selectedSeed),
        ...(seedDetails ? [mediaKey(seedDetails)] : []),
        ...currentRecs.map((m) => mediaKey(m)),
        ...nextRemoved,
        ...remainingQueue.map((m) => mediaKey(m)),
      ])
    );
    const excludeTitles = Array.from(
      new Set([
        selectedSeed.title,
        ...(seedDetails ? [seedDetails.title] : []),
        ...currentRecs.map((m) => m.title),
        ...remainingQueue.map((m) => m.title),
      ])
    );
    const activeKept = currentRecs.filter((m) => !nextRemoved.has(mediaKey(m)));

    try {
      const fresh = await fetchFreshReplacements({
        capturedVersion,
        seedMovieId: selectedSeed.tmdbId,
        seedMediaType: selectedSeed.mediaType ?? "movie",
        seedTitle: selectedSeed.title,
        activeKept,
        excludeKeys,
        excludeTitles,
      });

      if (sessionVersionRef.current !== capturedVersion) return;

      if (cancelledSwapIdsRef.current.has(swapId)) {
        appendToReplacementQueue(fresh);
        return;
      }

      if (fresh.length > 0) {
        const [replacement, ...spares] = fresh;
        const replacementKey = mediaKey(replacement);
        setRecommendations((prev) => {
          const next = insertReplacementAtRemovedMovie(
            prev,
            movieKey,
            replacement
          );
          recommendationsRef.current = next;
          return next;
        });
        appendToReplacementQueue(spares);
        setRecentlyReplacedIds((prev) => {
          const next = new Set(prev);
          next.add(replacementKey);
          return next;
        });
        setRemovalHistory((prev) => {
          const next = prev.map((rec) =>
            rec.id === swapId
              ? {
                  ...rec,
                  replacementKey,
                  replacementTitle: replacement.title,
                  status: "replaced" as const,
                }
              : rec
          );
          removalHistoryRef.current = next;
          return next;
        });
      } else {
        setRemovalHistory((prev) => {
          const next = prev.map((rec) =>
            rec.id === swapId ? { ...rec, status: "none" as const } : rec
          );
          removalHistoryRef.current = next;
          return next;
        });
        setReplacementNotice(
          "No additional titles matched your current filters — you can undo or widen your year range."
        );
      }
    } catch (err) {
      if (
        sessionVersionRef.current !== capturedVersion ||
        cancelledSwapIdsRef.current.has(swapId)
      ) {
        return;
      }
      setRemovalHistory((prev) => {
        const next = prev.map((rec) =>
          rec.id === swapId ? { ...rec, status: "none" as const } : rec
        );
        removalHistoryRef.current = next;
        return next;
      });
      setReplacementNotice(
        err instanceof Error
          ? `Could not fetch a replacement: ${err.message} — you can undo anytime.`
          : "Could not fetch a replacement right now — you can undo anytime."
      );
    }
  }

  function handleRevertRemoval(target: {
    swapId?: string;
    removedKey?: string;
  }) {
    const history = removalHistoryRef.current;
    const match = target.swapId
      ? history.find((r) => r.id === target.swapId)
      : [...history]
          .reverse()
          .find((r) => mediaKey(r.removedMovie) === target.removedKey);

    if (match && match.status === "replacing") {
      cancelledSwapIdsRef.current.add(match.id);
    }

    const result = revertRemovalTransition(
      {
        recommendations: recommendationsRef.current,
        removedKeys: removedIdsRef.current,
        removalHistory: removalHistoryRef.current,
        replacementQueue: replacementQueueRef.current,
      },
      target
    );

    recommendationsRef.current = result.recommendations;
    removedIdsRef.current = result.removedKeys;
    removalHistoryRef.current = result.removalHistory;
    replacementQueueRef.current = result.replacementQueue;

    setRecommendations(result.recommendations);
    setRemovedIds(result.removedKeys);
    setRemovalHistory(result.removalHistory);
    setReplacementQueue(result.replacementQueue);
    setReplacementNotice(null);

    if (result.revertedRecord?.replacementKey != null) {
      const replKey = result.revertedRecord.replacementKey;
      setRecentlyReplacedIds((prev) => {
        if (!prev.has(replKey)) return prev;
        const next = new Set(prev);
        next.delete(replKey);
        return next;
      });
    }
  }

  function moveActiveMovie(targetKey: string, delta: number) {
    const activeOrder = recommendations.filter((m) => !removedIds.has(mediaKey(m)));
    const idx = activeOrder.findIndex((m) => mediaKey(m) === targetKey);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= activeOrder.length) return;

    const swapTargetKey = mediaKey(activeOrder[targetIdx]);
    const fullIdxA = recommendations.findIndex((m) => mediaKey(m) === targetKey);
    const fullIdxB = recommendations.findIndex((m) => mediaKey(m) === swapTargetKey);
    if (fullIdxA < 0 || fullIdxB < 0) return;

    const next = [...recommendations];
    [next[fullIdxA], next[fullIdxB]] = [next[fullIdxB], next[fullIdxA]];
    setRecommendations(next);
  }

  function handleDrop(targetActiveIdx: number) {
    if (dragIndex === null || dragIndex === targetActiveIdx) {
      setDragIndex(null);
      setDragOverIndex(null);
      return;
    }

    const activeOrder = recommendations.filter((m) => !removedIds.has(mediaKey(m)));
    const moved = activeOrder[dragIndex];
    if (!moved) return;

    activeOrder.splice(dragIndex, 1);
    activeOrder.splice(targetActiveIdx, 0, moved);

    const removed = recommendations.filter((m) => removedIds.has(mediaKey(m)));
    setRecommendations([...activeOrder, ...removed]);
    setDragIndex(null);
    setDragOverIndex(null);
  }

  function handleLoadIntoStudio(detail: MovieListDetail) {
    const seedItem = detail.items.find((i) => i.isSeed) ?? null;
    const recItems = detail.items.filter((i) => !i.isSeed);
    const fallbackTmdbId =
      detail.seedTmdbId ?? seedItem?.tmdbId ?? detail.items[0]?.tmdbId ?? 27205;
    const fallbackTitle =
      detail.seedTitle ?? seedItem?.title ?? detail.title;
    const fallbackYear =
      detail.seedYear ?? seedItem?.releaseYear ?? "";
    const fallbackPoster =
      detail.seedPosterUrl ?? seedItem?.posterUrl ?? null;

    const seedMediaType: MediaType =
      detail.seedMediaType ?? seedItem?.mediaType ?? "movie";
    setSelectedSeed({
      tmdbId: fallbackTmdbId,
      mediaType: seedMediaType,
      isDocumentary:
        seedMediaType === "tv" ||
        Boolean(seedItem?.genres?.some((g) => g.toLowerCase() === "documentary")),
      title: fallbackTitle,
      originalTitle: fallbackTitle,
      releaseYear: fallbackYear,
      posterUrl: fallbackPoster,
      backdropUrl: seedItem?.backdropUrl ?? null,
      overview: seedItem?.overview ?? "",
      tmdbRating: seedItem?.tmdbRating ?? null,
      voteCount: 0,
    });
    setSeedDetails(seedItem);
    setIncludeDocSeries(
      seedMediaType === "tv" || detail.items.some((i) => i.mediaType === "tv")
    );
    setIncludeSeed(Boolean(seedItem));
    setRecommendations(recItems);
    setRemovedIds(new Set());
    resetReplacementState();
    setListTitle(detail.title);
    setListDescription(detail.description);
    setVibePrompt(detail.vibePrompt ?? "");
    setEditingListId(detail.id);
    setInterview(null);
    setQaHistory([]);
    setPublishedList(null);
    setSourceInfo(null);
    setError(null);
    setActiveTab("curate");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handlePublishList(asNew = false) {
    if (!currentUser) {
      window.location.assign("/login");
      return;
    }
    if (keptMovies.length === 0) {
      setError("Keep at least one movie before saving to Nuvio.");
      return;
    }
    const finalTitle =
      listTitle.trim() || `If You Loved ${selectedSeed?.title ?? "This"}`;

    setSavingList(true);
    setError(null);
    try {
      const updatingExisting = Boolean(editingListId) && !asNew;
      const res = await fetch(
        updatingExisting ? `/api/lists/${editingListId}` : "/api/lists",
        {
          method: updatingExisting ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            updatingExisting
              ? {
                  title: finalTitle,
                  description: listDescription.trim(),
                  items: keptMovies,
                }
              : {
                  title: finalTitle,
                  description: listDescription.trim(),
                  seedTmdbId: seedDetails?.tmdbId ?? selectedSeed?.tmdbId ?? null,
                  seedMediaType: seedDetails?.mediaType ?? selectedSeed?.mediaType ?? "movie",
                  seedTitle: seedDetails?.title ?? selectedSeed?.title ?? null,
                  seedYear:
                    seedDetails?.releaseYear ?? selectedSeed?.releaseYear ?? null,
                  seedPosterUrl:
                    seedDetails?.posterUrl ?? selectedSeed?.posterUrl ?? null,
                  vibePrompt: vibePrompt.trim() || null,
                  items: keptMovies,
                }
          ),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to publish list");

      const saved = data.list as MovieListDetail;
      setPublishedList(saved);
      setEditingListId(saved.id);
      await refreshLists();
      await refreshSettings();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save movie list");
    } finally {
      setSavingList(false);
    }
  }

  async function handleCopyQuickManifest() {
    if (!settings) return;
    const url = `${window.location.origin}/addon/${settings.addonToken}/manifest.json`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedQuick(true);
      setTimeout(() => setCopiedQuick(false), 2000);
    } catch {
      setActiveTab("setup");
    }
  }

  const activeRecommendations = useMemo(
    () => recommendations.filter((m) => !removedIds.has(mediaKey(m))),
    [recommendations, removedIds]
  );

  const hasDraft = recommendations.length > 0;
  const seedPoster = seedDetails?.posterUrl ?? selectedSeed?.posterUrl ?? null;
  const rawBackdrop = seedDetails?.backdropUrl ?? selectedSeed?.backdropUrl ?? null;
  const seedBackdrop =
    rawBackdrop && rawBackdrop.trim().length > 0 ? rawBackdrop : null;
  const isSeedDocSeries =
    (seedDetails?.mediaType ?? selectedSeed?.mediaType) === "tv";
  const isSeedDocumentary = Boolean(
    isSeedDocSeries ||
      selectedSeed?.isDocumentary ||
      seedDetails?.genres?.some((g) => g.toLowerCase() === "documentary")
  );
  const seedKind: "movie" | "documentary" | "docuseries" = isSeedDocSeries
    ? "docuseries"
    : isSeedDocumentary
      ? "documentary"
      : "movie";

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <button
            type="button"
            className="brand"
            onClick={() => setActiveTab("curate")}
          >
            <img
              src="/cinephind-mark.png"
              alt="Cinephind logo"
              className="brand-logo-img"
            />
            <div className="brand-text">
              <span className="brand-name">Cinephind</span>
            </div>
          </button>

          <div className="topbar-right">
            <nav className="nav-tabs" aria-label="Main navigation">
              <button
                type="button"
                className={`nav-tab ${activeTab === "curate" ? "active" : ""}`}
                onClick={() => setActiveTab("curate")}
              >
                <Sparkles size={14} /> Curate
              </button>
              <button
                type="button"
                className={`nav-tab ${activeTab === "lists" ? "active" : ""}`}
                onClick={() => {
                  setActiveTab("lists");
                  refreshLists();
                }}
              >
                <Library size={14} /> My Lists
                {savedLists.length > 0 ? (
                  <span className="nav-count">{savedLists.length}</span>
                ) : null}
              </button>
              <button
                type="button"
                className={`nav-tab ${activeTab === "setup" ? "active" : ""}`}
                onClick={() => setActiveTab("setup")}
              >
                <Settings2 size={14} /> Nuvio Setup
              </button>
            </nav>

            <div className="topbar-actions">
              {currentUser ? (
                <>
                  <button
                    type="button"
                    className={`ai-pill ${aiStatus?.canUseAi ? "ready" : ""}`}
                    onClick={openAiVaultOrSignIn}
                    title="Configure your encrypted AI API key"
                  >
                    {aiStatus?.canUseAi ? (
                      <>
                        <Sparkles size={13} />
                        <span>
                          {aiStatus.activeLabel ||
                            getPresetMeta(aiStatus.presetId, aiStatus.provider).shortLabel}
                        </span>
                      </>
                    ) : (
                      <>
                        <KeyRound size={13} />
                        <span>Connect AI</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={async () => {
                      await fetch("/api/auth/logout", { method: "POST" });
                      window.location.assign("/");
                    }}
                    title={`Sign out (${currentUser.email ?? "account"})`}
                    aria-label="Sign out"
                  >
                    <LogOut size={14} />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => window.location.assign("/login")}
                >
                  <LogIn size={13} /> Sign In
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="main-container">
        {activeTab === "curate" ? (
          <>
            {publishedList ? (
              <div className="notice-banner notice-success">
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <CheckCircle2 size={19} style={{ flexShrink: 0 }} />
                  <div>
                    <strong>&ldquo;{publishedList.title}&rdquo; is live in Nuvio</strong>{" "}
                    — {publishedList.items.length}{" "}
                    {publishedList.items.length === 1 ? "title" : "titles"} synced
                    to your addon.
                  </div>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleCopyQuickManifest}
                  >
                    {copiedQuick ? (
                      <>
                        <Check size={13} /> URL Copied
                      </>
                    ) : (
                      "Copy Addon URL"
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setPushModalData({
                        listId: publishedList.id,
                        listTitle: publishedList.title,
                        movies: publishedList.items.map((item) => ({
                          imdbId: item.imdbId,
                          tmdbId: item.tmdbId,
                          mediaType: item.mediaType ?? "movie",
                        })),
                      })
                    }
                  >
                    <Send size={13} /> Push to MDBList
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setActiveTab("lists")}
                  >
                    View My Lists
                  </button>
                </div>
              </div>
            ) : null}

            {error ? (
              <div className="notice-banner notice-error">
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <AlertTriangle size={16} />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  aria-label="Dismiss error"
                >
                  <X size={15} />
                </button>
              </div>
            ) : null}

            <div className={`curate-hero ${selectedSeed ? "compact" : ""}`}>
              {!selectedSeed ? (
                <>
                  <h1 className="hero-title">
                    Start with one -
                    <br />
                    leave with a list.
                  </h1>
                  <p className="hero-subtitle">
                    AI-powered discovery for Movies &amp; Documentaries with
                    IMDb, Rotten Tomatoes,
                    <br />
                    and Metacritic scores.
                  </p>
                </>
              ) : null}

              <MovieSearchBox
                id="seed-movie-search"
                placeholder={
                  selectedSeed
                    ? "Switch to a different movie, documentary, or docuseries..."
                    : "Start with a movie or documentary"
                }
                compact={Boolean(selectedSeed)}
                onSelect={selectSeedMovie}
              />
            </div>

            {!selectedSeed ? (
              <section className="starter-showcase" aria-label="Start with a classic">
                <div className="starter-showcase-header">
                  <span className="section-label" style={{ margin: 0 }}>
                    Or start with a modern classic
                  </span>
                </div>
                {starterMovies.length > 0 ? (
                  <div className="starter-posters-grid">
                    {starterMovies.map((movie) => (
                      <button
                        key={movie.tmdbId}
                        type="button"
                        className="starter-poster-card"
                        onClick={() => selectSeedMovie(movie)}
                      >
                        <div className="starter-poster-frame">
                          {movie.posterUrl ? (
                            <img
                              src={movie.posterUrl}
                              alt={movie.title}
                              className="starter-poster-img"
                              loading="lazy"
                            />
                          ) : (
                            <div className="card-poster-placeholder">
                              <Film size={24} />
                            </div>
                          )}
                          {movie.tmdbRating ? (
                            <span className="starter-rating-pill">
                              <Star size={10} fill="#e5a93b" color="#e5a93b" />
                              {movie.tmdbRating.toFixed(1)}
                            </span>
                          ) : null}
                          <div className="starter-poster-sheen" />
                        </div>
                        <div className="starter-poster-meta">
                          <span className="starter-poster-title">{movie.title}</span>
                          <span className="starter-poster-year">
                            {movie.releaseYear || "TBA"}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="starter-row">
                    {FALLBACK_STARTER_MOVIES.map((s) => (
                      <button
                        key={s.tmdbId}
                        type="button"
                        className="starter-chip"
                        onClick={() => selectStarter(s)}
                      >
                        {s.title}
                      </button>
                    ))}
                  </div>
                )}
              </section>
            ) : null}

            {selectedSeed ? (
              <div className="seed-banner">
                {seedBackdrop ? (
                  <img
                    src={seedBackdrop}
                    alt=""
                    className="seed-backdrop"
                    aria-hidden="true"
                  />
                ) : null}
                <div className="seed-scrim" />
                <div className="seed-content">
                  {seedPoster ? (
                    <img
                      src={seedPoster}
                      alt={selectedSeed.title}
                      className="seed-poster"
                    />
                  ) : (
                    <div
                      className="seed-poster"
                      style={{ display: "grid", placeItems: "center" }}
                    >
                      <Film size={28} color="#706d67" />
                    </div>
                  )}

                  <div className="seed-info">
                    <div className="seed-header-row">
                      <div>
                        <h2 className="seed-title">
                          {seedDetails?.title ?? selectedSeed.title}
                        </h2>
                        <div className="seed-meta-line">
                          <span>
                            {seedDetails?.releaseYear ||
                              selectedSeed.releaseYear ||
                              "TBA"}
                          </span>
                          {(seedDetails?.mediaType ?? selectedSeed.mediaType) === "tv" ? (
                            <span className="media-type-pill doc-series">Doc Series</span>
                          ) : selectedSeed.isDocumentary ? (
                            <span className="media-type-pill doc-film">Documentary</span>
                          ) : null}
                          {seedDetails ? (
                            <span>{formatSeriesMeta(seedDetails)}</span>
                          ) : null}
                          {seedDetails?.genres?.length ? (
                            <span>· {seedDetails.genres.slice(0, 3).join(", ")}</span>
                          ) : null}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          setSelectedSeed(null);
                          setSeedDetails(null);
                          setRecommendations([]);
                          setPublishedList(null);
                        }}
                      >
                        {isSeedDocumentary ? "Change Title" : "Change Movie"}
                      </button>
                    </div>

                    <RatingBadges
                      imdbRating={seedDetails?.imdbRating}
                      rtScore={seedDetails?.rtScore}
                      metacriticScore={seedDetails?.metacriticScore}
                      tmdbRating={
                        seedDetails?.tmdbRating ?? selectedSeed.tmdbRating
                      }
                    />

                    {seedDetails?.overview || selectedSeed.overview ? (
                      <p className="seed-overview">
                        {seedDetails?.overview || selectedSeed.overview}
                      </p>
                    ) : null}

                    <div className="curate-controls">
                      <div className="control-group grow">
                        <label htmlFor="vibe-prompt" className="control-label">
                          Optional vibe or filter direction
                        </label>
                        <input
                          id="vibe-prompt"
                          type="text"
                          className="text-input"
                          value={vibePrompt}
                          onChange={(e) => setVibePrompt(e.target.value)}
                          placeholder="e.g. slower psychological tension, 2000s+, lesser-known gems"
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !curating) handleCurate();
                          }}
                        />
                      </div>

                      <div className="control-group">
                        <label htmlFor="era-select" className="control-label">
                          {isSeedDocumentary ? "Release Era" : "Movie Era"}
                        </label>
                        <select
                          id="era-select"
                          className="text-input era-select"
                          value={
                            showCustomEraInputs
                              ? "custom"
                              : matchEraPresetId(minReleaseYear, maxReleaseYear)
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === "custom") {
                              setShowCustomEraInputs(true);
                              return;
                            }
                            setShowCustomEraInputs(false);
                            const preset = ERA_PRESETS.find((p) => p.id === val);
                            updateYearBounds(preset?.min ?? null, preset?.max ?? null);
                          }}
                        >
                          {ERA_PRESETS.map((preset) => (
                            <option key={preset.id} value={preset.id}>
                              {preset.label}
                            </option>
                          ))}
                          <option value="custom">Custom range…</option>
                        </select>
                      </div>

                      {showCustomEraInputs ||
                      matchEraPresetId(minReleaseYear, maxReleaseYear) === "custom" ? (
                        <div className="control-group">
                          <span className="control-label">Year Range</span>
                          <div className="year-range-compact">
                            <input
                              type="number"
                              className="text-input"
                              min={MIN_ALLOWED_YEAR}
                              max={MAX_ALLOWED_YEAR}
                              value={minReleaseYear ?? ""}
                              onChange={(e) => {
                                const raw = e.target.value.trim();
                                updateYearBounds(
                                  raw ? Math.trunc(Number(raw)) : null,
                                  maxReleaseYear
                                );
                              }}
                              placeholder="From"
                              aria-label="Minimum release year"
                            />
                            <span style={{ color: "var(--text-muted)" }}>–</span>
                            <input
                              type="number"
                              className="text-input"
                              min={MIN_ALLOWED_YEAR}
                              max={MAX_ALLOWED_YEAR}
                              value={maxReleaseYear ?? ""}
                              onChange={(e) => {
                                const raw = e.target.value.trim();
                                updateYearBounds(
                                  minReleaseYear,
                                  raw ? Math.trunc(Number(raw)) : null
                                );
                              }}
                              placeholder="To"
                              aria-label="Maximum release year"
                            />
                          </div>
                        </div>
                      ) : null}

                      <div className="control-group">
                        <span className="control-label">Titles</span>
                        <div className="segmented" role="group" aria-label="Pick count">
                          {([8, 12, 16] as const).map((n) => (
                            <button
                              key={n}
                              type="button"
                              className={`seg-btn ${requestedCount === n ? "active" : ""}`}
                              onClick={() => setRequestedCount(n)}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="control-group">
                        <span className="control-label">Docuseries</span>
                        <button
                          type="button"
                          className={`toggle-chip ${includeDocSeries ? "on" : ""}`}
                          onClick={() => {
                            setIncludeDocSeries((v) => !v);
                            replacementQueueRef.current = [];
                            setReplacementQueue([]);
                          }}
                          title="Include matching documentary series & miniseries"
                        >
                          {includeDocSeries ? <Check size={13} /> : <Plus size={13} />}
                          Include Docuseries
                        </button>
                      </div>

                      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                        {aiStatus?.canUseAi ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary btn-lg"
                              onClick={() => handleStartInterview(1)}
                              disabled={loadingInterview || curating}
                            >
                              {loadingInterview ? (
                                <>
                                  <Loader2 size={16} className="spin" /> Preparing Questions…
                                </>
                              ) : (
                                <>
                                  <MessageSquare size={16} /> Guided AI Discovery
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-lg"
                              onClick={() => handleCurate()}
                              disabled={curating || loadingInterview}
                            >
                              {curating ? (
                                <>
                                  <Loader2 size={16} className="spin" /> Curating…
                                </>
                              ) : (
                                <>
                                  <Sparkles size={16} />{" "}
                                  {hasDraft ? "Re-curate Now" : "Quick Curate"}
                                </>
                              )}
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary btn-lg"
                              onClick={() => handleCurate()}
                              disabled={curating}
                            >
                              {curating ? (
                                <>
                                  <Loader2 size={16} className="spin" /> Curating…
                                </>
                              ) : (
                                <>
                                  <Sparkles size={16} />{" "}
                                  {hasDraft
                                    ? "Re-curate List"
                                    : isSeedDocumentary
                                      ? "Curate Similar Documentaries"
                                      : "Curate Similar Movies"}
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-lg"
                              onClick={openAiVaultOrSignIn}
                            >
                              <KeyRound size={15} />{" "}
                              {currentUser
                                ? "Connect AI for Guided Q&A"
                                : "Sign In for Guided AI & Sync"}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {selectedSeed && interview && !curating ? (
              <GuidedInterviewPanel
                key={`${selectedSeed.tmdbId}-${interview.round}`}
                seedTitle={seedDetails?.title ?? selectedSeed.title}
                seedKind={seedKind}
                interview={interview}
                priorQA={qaHistory}
                count={requestedCount}
                onCountChange={setRequestedCount}
                minReleaseYear={minReleaseYear}
                maxReleaseYear={maxReleaseYear}
                onYearBoundsChange={(min, max) => {
                  updateYearBounds(min, max);
                  setShowCustomEraInputs(matchEraPresetId(min, max) === "custom");
                }}
                loadingFollowUp={loadingFollowUp}
                curating={curating}
                onAskFollowUp={(answers) =>
                  handleStartInterview(interview.round + 1, answers)
                }
                onFinishAndCurate={(allAnswers) => handleCurate(allAnswers)}
                onCancel={() => setInterview(null)}
              />
            ) : null}

            {sourceInfo?.warning ? (
              <div className="notice-banner notice-info">
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <Sparkles size={15} color="#e5a93b" style={{ flexShrink: 0 }} />
                  <span>{sourceInfo.warning}</span>
                </div>
                {!aiStatus?.configured ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={openAiVaultOrSignIn}
                  >
                    <KeyRound size={13} />{" "}
                    {currentUser ? "Connect AI API Key" : "Sign In / Create Account"}
                  </button>
                ) : null}
              </div>
            ) : null}

            {curating || refining ? (
              <div>
                <div className="section-label">
                  {refining
                    ? "Refining your lineup with AI & verifying IMDb / Rotten Tomatoes scores…"
                    : "Curating similar films & verifying IMDb / Rotten Tomatoes scores…"}
                </div>
                <div className="movie-grid">
                  {Array.from({ length: requestedCount }).map((_, idx) => (
                    <div key={idx} className="skeleton-card">
                      <div className="skeleton-poster skeleton-shimmer" />
                      <div style={{ padding: 14 }}>
                        <div
                          className="skeleton-line skeleton-shimmer"
                          style={{ width: "42%" }}
                        />
                        <div
                          className="skeleton-line skeleton-shimmer"
                          style={{ width: "86%", height: 16 }}
                        />
                        <div
                          className="skeleton-line skeleton-shimmer"
                          style={{ width: "68%" }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : hasDraft ? (
              <>
                <div className="review-header">
                  <div className="review-title-grid">
                    <div className="control-group">
                      <label htmlFor="list-title-input" className="control-label">
                        Nuvio List Title
                      </label>
                      <input
                        id="list-title-input"
                        type="text"
                        className="text-input"
                        value={listTitle}
                        onChange={(e) => setListTitle(e.target.value)}
                        placeholder="Give your list a name…"
                      />
                    </div>
                    <div className="control-group">
                      <label htmlFor="list-desc-input" className="control-label">
                        List Note (Optional)
                      </label>
                      <input
                        id="list-desc-input"
                        type="text"
                        className="text-input"
                        value={listDescription}
                        onChange={(e) => setListDescription(e.target.value)}
                        placeholder="Short description for your list archive"
                      />
                    </div>
                  </div>

                  <div className="refine-bar">
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <input
                        type="text"
                        className="text-input"
                        value={refinePrompt}
                        onChange={(e) => setRefinePrompt(e.target.value)}
                        placeholder={
                          isSeedDocumentary
                            ? "Refine this lineup (e.g. 'more investigative, fewer nature series, 2010s+')"
                            : "Refine this lineup (e.g. 'more courtroom tension, fewer action films, 1990s+')"
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && refinePrompt.trim() && !refining) {
                            handleRefineWithAi();
                          }
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={refining || !refinePrompt.trim()}
                      onClick={handleRefineWithAi}
                    >
                      <Wand2 size={14} /> Refine Lineup
                    </button>
                    {aiStatus?.canUseAi ? (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={loadingInterview}
                        onClick={() => handleStartInterview(1)}
                      >
                        <MessageSquare size={14} /> Guided Q&amp;A
                      </button>
                    ) : null}
                  </div>

                  <div className="review-toolbar">
                    <div className="toolbar-left">
                      <span className="count-summary">
                        <strong>{keptMovies.length}</strong>{" "}
                        {isSeedDocumentary ||
                        keptMovies.some((m) => m.mediaType === "tv")
                          ? keptMovies.length === 1
                            ? "title"
                            : "titles"
                          : keptMovies.length === 1
                            ? "movie"
                            : "movies"}{" "}
                        kept
                        {removedMovies.length > 0
                          ? ` · ${removedMovies.length} removed`
                          : ""}
                      </span>

                      {sourceInfo?.source === "ai" ? (
                        <span className="status-pill synced">
                          AI Curated · {sourceInfo.model}
                        </span>
                      ) : null}

                      {seedDetails?.imdbId ? (
                        <button
                          type="button"
                          className={`toggle-chip ${includeSeed ? "on" : ""}`}
                          onClick={() => setIncludeSeed((v) => !v)}
                        >
                          {includeSeed ? <Check size={13} /> : <Plus size={13} />}
                          Include &ldquo;{seedDetails.title}&rdquo;
                        </button>
                      ) : null}
                    </div>

                    <div className="toolbar-right">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setShowAddDrawer((v) => !v)}
                      >
                        <Plus size={14} />{" "}
                        {isSeedDocumentary ? "Add Title" : "Add Movie"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={handleGenerateMore}
                        disabled={loadingMore}
                      >
                        {loadingMore ? (
                          <>
                            <Loader2 size={14} className="spin" /> Finding more…
                          </>
                        ) : (
                          <>
                            <Sparkles size={14} /> Generate More Picks
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {showAddDrawer ? (
                    <div className="manual-add-drawer">
                      <div style={{ flex: 1, minWidth: 240 }}>
                        <MovieSearchBox
                          compact
                          autoFocus
                          id="manual-add-search"
                          placeholder={
                            isSeedDocumentary
                              ? "Search TMDB to add any documentary or movie manually…"
                              : "Search TMDB to add any movie manually…"
                          }
                          onSelect={handleManualAdd}
                        />
                      </div>
                      {addingManual ? (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            fontSize: 12.5,
                            color: "var(--text-secondary)",
                          }}
                        >
                          <Loader2 size={14} className="spin" /> Adding…
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setShowAddDrawer(false)}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>

                <div className="section-label">
                  Review your lineup · delete any pick for a fresh replacement · drag or use arrows to reorder
                </div>

                {removalHistory.length > 0 ? (
                  (() => {
                    const latest = removalHistory[removalHistory.length - 1];
                    return (
                      <div className="undo-swap-bar" role="status" aria-live="polite">
                        <div className="undo-swap-text">
                          {latest.status === "replacing" ? (
                            <>
                              <Loader2 size={14} className="spin" />
                              <span>
                                Removed <strong>&ldquo;{latest.removedMovie.title}&rdquo;</strong>{" "}
                                — proposing a replacement…
                              </span>
                            </>
                          ) : latest.status === "replaced" && latest.replacementTitle ? (
                            <span>
                              Replaced <strong>&ldquo;{latest.removedMovie.title}&rdquo;</strong>{" "}
                              with <strong>&ldquo;{latest.replacementTitle}&rdquo;</strong>
                            </span>
                          ) : (
                            <span>
                              Removed <strong>&ldquo;{latest.removedMovie.title}&rdquo;</strong>
                            </span>
                          )}
                          {removalHistory.length > 1 ? (
                            <span className="undo-swap-count">
                              {removalHistory.length} removed · click Undo to step back
                            </span>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleRevertRemoval({ swapId: latest.id })}
                        >
                          <RotateCcw size={13} /> Undo
                        </button>
                      </div>
                    );
                  })()
                ) : null}

                {replacementNotice ? (
                  <div className="notice-banner notice-info">
                    <span>{replacementNotice}</span>
                    <button
                      type="button"
                      onClick={() => setReplacementNotice(null)}
                      aria-label="Dismiss replacement notice"
                    >
                      <X size={15} />
                    </button>
                  </div>
                ) : null}

                <div className="movie-grid">
                  {includeSeed && seedDetails?.imdbId ? (
                    <article className="movie-card">
                      <div className="card-poster-wrap">
                        {seedDetails.posterUrl ? (
                          <img
                            src={seedDetails.posterUrl}
                            alt={seedDetails.title}
                            className="card-poster"
                          />
                        ) : (
                          <div className="card-poster-placeholder">
                            <Film size={28} />
                          </div>
                        )}
                        <span className="card-seed-badge">#1 Seed</span>
                        <div className="card-actions-overlay">
                          <button
                            type="button"
                            className="icon-btn remove"
                            onClick={() => setIncludeSeed(false)}
                            aria-label={`Remove seed movie ${seedDetails.title}`}
                            title="Exclude seed movie"
                          >
                            <X size={15} />
                          </button>
                        </div>
                      </div>
                      <div className="card-body">
                        <span className="card-tag">
                          {seedDetails.mediaType === "tv" ? "Seed Doc Series" : "Seed Movie"}
                        </span>
                        <h3 className="card-title">{seedDetails.title}</h3>
                        <div className="card-sub">
                          {seedDetails.releaseYear || "TBA"}
                          {formatSeriesMeta(seedDetails)}
                        </div>
                        <RatingBadges
                          imdbRating={seedDetails.imdbRating}
                          rtScore={seedDetails.rtScore}
                          metacriticScore={seedDetails.metacriticScore}
                          tmdbRating={seedDetails.tmdbRating}
                        />
                        <p className="card-reason">
                          The anchor film inspiring this collection.
                        </p>
                      </div>
                    </article>
                  ) : null}

                  {(() => {
                    const replacingByRemovedKey = new Map<string, RemovalRecord>();
                    for (const rec of removalHistory) {
                      if (rec.status === "replacing") {
                        replacingByRemovedKey.set(mediaKey(rec.removedMovie), rec);
                      }
                    }
                    const activeCountBefore = (includeSeed && seedDetails?.imdbId ? 2 : 1);
                    let activeCursor = 0;

                    return recommendations.map((movie) => {
                      const itemKey = mediaKey(movie);
                      if (removedIds.has(itemKey)) {
                        const pending = replacingByRemovedKey.get(itemKey);
                        if (!pending) return null;
                        return (
                          <article
                            key={`replacing-${pending.id}`}
                            className="movie-card replacing-card"
                            aria-busy="true"
                          >
                            <div className="card-poster-wrap skeleton-shimmer" />
                            <div className="card-body">
                              <span className="card-tag">Finding Replacement</span>
                              <h3 className="card-title">
                                Replacing &ldquo;{pending.removedMovie.title}&rdquo;…
                              </h3>
                              <p className="card-reason">
                                Proposing a new pick matching your preferences and year range.
                              </p>
                              <div className="card-footer">
                                <span
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 6,
                                    fontSize: 11.5,
                                    color: "var(--text-secondary)",
                                  }}
                                >
                                  <Loader2 size={13} className="spin" /> Loading…
                                </span>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() =>
                                    handleRevertRemoval({ swapId: pending.id })
                                  }
                                >
                                  <RotateCcw size={13} /> Undo
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      }

                      const idx = activeCursor++;
                      const displayRank = activeCountBefore + idx;
                      const isReplacement = recentlyReplacedIds.has(itemKey);

                      return (
                        <article
                          key={itemKey}
                          draggable
                          onDragStart={() => setDragIndex(idx)}
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (dragOverIndex !== idx) setDragOverIndex(idx);
                          }}
                          onDragLeave={() => {
                            if (dragOverIndex === idx) setDragOverIndex(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            handleDrop(idx);
                          }}
                          onDragEnd={() => {
                            setDragIndex(null);
                            setDragOverIndex(null);
                          }}
                          className={`movie-card ${
                            isReplacement ? "is-replacement" : ""
                          } ${dragIndex === idx ? "dragging" : ""} ${
                            dragOverIndex === idx ? "drag-over" : ""
                          }`}
                        >
                          <div className="card-poster-wrap">
                            {movie.posterUrl ? (
                              <img
                                src={movie.posterUrl}
                                alt={movie.title}
                                className="card-poster"
                                loading="lazy"
                              />
                            ) : (
                              <div className="card-poster-placeholder">
                                <Film size={28} />
                              </div>
                            )}
                            <span className="card-rank">#{displayRank}</span>
                            {isReplacement ? (
                              <span className="card-new-badge">New pick</span>
                            ) : null}
                            {movie.mediaType === "tv" ? (
                              <span className="card-series-badge">Doc Series</span>
                            ) : null}
                            <div className="card-actions-overlay">
                              <button
                                type="button"
                                className="icon-btn remove"
                                onClick={() => handleDeleteAndReplace(movie, idx)}
                                aria-label={`Delete ${movie.title} and propose replacement`}
                                title="Delete & propose replacement"
                              >
                                <X size={15} />
                              </button>
                            </div>
                            <div className="card-drag-hint" title="Drag to reorder">
                              <GripVertical size={15} />
                            </div>
                          </div>

                          <div className="card-body">
                            {movie.matchTag ? (
                              <span className="card-tag">{movie.matchTag}</span>
                            ) : null}
                            <h3 className="card-title">{movie.title}</h3>
                            <div className="card-sub">
                              {movie.releaseYear || "TBA"}
                              {formatSeriesMeta(movie)}
                              {movie.genres[0] ? ` · ${movie.genres[0]}` : ""}
                            </div>
                            <RatingBadges
                              imdbRating={movie.imdbRating}
                              rtScore={movie.rtScore}
                              metacriticScore={movie.metacriticScore}
                              tmdbRating={movie.tmdbRating}
                            />
                            {movie.curatorReason ? (
                              <p className="card-reason">{movie.curatorReason}</p>
                            ) : null}

                            <div className="card-footer">
                              <span
                                style={{
                                  fontFamily: "var(--font-mono)",
                                  fontSize: 11,
                                  color: "var(--text-muted)",
                                }}
                              >
                                {movie.imdbId}
                              </span>
                              <div className="reorder-pair">
                                <button
                                  type="button"
                                  className="icon-btn"
                                  disabled={idx === 0}
                                  onClick={() => moveActiveMovie(itemKey, -1)}
                                  aria-label={`Move ${movie.title} earlier`}
                                  title="Move earlier"
                                >
                                  <ArrowLeft size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="icon-btn"
                                  disabled={idx === activeRecommendations.length - 1}
                                  onClick={() => moveActiveMovie(itemKey, 1)}
                                  aria-label={`Move ${movie.title} later`}
                                  title="Move later"
                                >
                                  <ArrowRight size={13} />
                                </button>
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    });
                  })()}
                </div>

                {removedMovies.length > 0 ? (
                  <>
                    <div className="section-label">
                      Removed picks ({removedMovies.length}) — click revert to bring any title back
                    </div>
                    <div className="movie-grid">
                      {removedMovies.map((movie) => {
                        const movieKey = mediaKey(movie);
                        const swapRec = [...removalHistory]
                          .reverse()
                          .find((r) => mediaKey(r.removedMovie) === movieKey);
                        const hasActiveReplacement =
                          swapRec?.replacementKey != null &&
                          swapRec.replacementTitle &&
                          !removedIds.has(swapRec.replacementKey) &&
                          recommendations.some(
                            (m) => mediaKey(m) === swapRec.replacementKey
                          );
                        return (
                          <article
                            key={`removed-${movieKey}`}
                            className="movie-card removed"
                          >
                            <div className="card-poster-wrap">
                              {movie.posterUrl ? (
                                <img
                                  src={movie.posterUrl}
                                  alt={movie.title}
                                  className="card-poster"
                                  loading="lazy"
                                />
                              ) : (
                                <div className="card-poster-placeholder">
                                  <Film size={24} />
                                </div>
                              )}
                            </div>
                            <div className="card-body">
                              <h3 className="card-title">{movie.title}</h3>
                              <div className="card-sub">
                                {movie.releaseYear || "TBA"}
                                {movie.mediaType === "tv" ? " · Doc Series" : ""}
                              </div>
                              {hasActiveReplacement ? (
                                <div className="card-replaced-note">
                                  Replaced by {swapRec.replacementTitle}
                                </div>
                              ) : null}
                              <div className="card-footer">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  style={{ width: "100%" }}
                                  onClick={() =>
                                    handleRevertRemoval({
                                      removedKey: movieKey,
                                    })
                                  }
                                >
                                  <RotateCcw size={13} /> Revert to List
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </>
                ) : null}

                <div className="publish-bar">
                  <div className="publish-summary">
                    <span className="publish-title">
                      {listTitle.trim() || `If You Loved ${selectedSeed?.title}`}
                    </span>
                    <span className="publish-meta">
                      {keptMovies.length} verified{" "}
                      {isSeedDocumentary ||
                      keptMovies.some((m) => m.mediaType === "tv")
                        ? keptMovies.length === 1
                          ? "title"
                          : "titles"
                        : keptMovies.length === 1
                          ? "movie"
                          : "movies"}{" "}
                      ready for Nuvio Player
                    </span>
                  </div>
                  <div className="publish-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={keptMovies.length === 0}
                      onClick={() => {
                        if (!currentUser) {
                          window.location.assign("/login");
                          return;
                        }
                        setPushModalData({
                          listTitle:
                            listTitle.trim() ||
                            `If You Loved ${selectedSeed?.title ?? ""}`,
                          movies: keptMovies.map((m) => ({
                            imdbId: m.imdbId,
                            tmdbId: m.tmdbId,
                            mediaType: m.mediaType ?? "movie",
                          })),
                        });
                      }}
                    >
                      <Send size={14} /> Push to MDBList
                    </button>
                    {editingListId ? (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={savingList || keptMovies.length === 0}
                        onClick={() => handlePublishList(true)}
                      >
                        Save as New
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={savingList || keptMovies.length === 0}
                      onClick={() => handlePublishList(false)}
                    >
                      {savingList ? (
                        <>
                          <Loader2 size={15} className="spin" /> Publishing…
                        </>
                      ) : (
                        <>
                          <Check size={16} />{" "}
                          {editingListId
                            ? "Update Nuvio List"
                            : "Save & Publish to Nuvio"}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </>
            ) : null}
          </>
        ) : !currentUser ? (
          <section className="panel" style={{ maxWidth: 540, margin: "48px auto", textAlign: "center", alignItems: "center" }}>
            <KeyRound size={26} color="#e5a93b" />
            <h2 className="panel-title">
              {activeTab === "lists"
                ? "Sign in to save & manage your lists"
                : "Sign in for your private Nuvio addon URL"}
            </h2>
            <p className="panel-desc">
              Every free account gets its own isolated movie lists, personal
              Nuvio / Stremio addon link, and AES-256 encrypted API key vault
              (AI, MDBList, and RPDB).
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 6 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => window.location.assign("/login")}
              >
                <LogIn size={14} /> Sign In / Create Account
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setActiveTab("curate")}
              >
                Continue with Smart Engine
              </button>
            </div>
          </section>
        ) : activeTab === "lists" ? (
          <MyListsView
            lists={savedLists}
            onRefreshLists={refreshLists}
            onOpenPushModal={(payload) => setPushModalData(payload)}
            onLoadIntoStudio={handleLoadIntoStudio}
            onStartCurating={() => setActiveTab("curate")}
          />
        ) : (
          <NuvioSetupView
            settings={settings}
            aiStatus={aiStatus}
            onSettingsUpdated={(updated) => setSettings(updated)}
            onOpenAiVault={openAiVaultOrSignIn}
          />
        )}
      </main>

      <footer className="app-footer">
        Cinephind · Powered by TMDB, OMDb, MDBList &amp; Vercel AI Gateway ·
        Synced live to Nuvio &amp; Stremio Player
      </footer>

      {pushModalData ? (
        <MdblistPushModal
          listId={pushModalData.listId}
          listTitle={pushModalData.listTitle}
          movies={pushModalData.movies}
          onClose={() => setPushModalData(null)}
          onSynced={() => refreshLists()}
        />
      ) : null}

      {showAiVault ? (
        <AiVaultModal
          status={aiStatus}
          onStatusChanged={(next) => setAiStatus(next)}
          onClose={() => setShowAiVault(false)}
        />
      ) : null}
    </div>
  );
}
