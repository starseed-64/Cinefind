"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Film,
  GripVertical,
  Library,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  Settings2,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import type {
  AppSettings,
  CuratedMovie,
  MovieListDetail,
  MovieListSummary,
  RecommendResponse,
  TmdbSearchMovie,
} from "@/lib/types";
import { MovieSearchBox } from "./MovieSearchBox";
import { RatingBadges } from "./RatingBadges";
import { MdblistPushModal } from "./MdblistPushModal";
import { MyListsView } from "./MyListsView";
import { NuvioSetupView } from "./NuvioSetupView";

type Tab = "curate" | "lists" | "setup";

const FALLBACK_STARTER_MOVIES: Array<{ tmdbId: number; title: string; year: string }> = [
  { tmdbId: 27205, title: "Inception", year: "2010" },
  { tmdbId: 146233, title: "Prisoners", year: "2013" },
  { tmdbId: 335984, title: "Blade Runner 2049", year: "2017" },
  { tmdbId: 496243, title: "Parasite", year: "2019" },
  { tmdbId: 329865, title: "Arrival", year: "2016" },
];

interface AppShellProps {
  initialSettings: AppSettings | null;
  initialLists: MovieListSummary[];
  starterMovies?: TmdbSearchMovie[];
}

export function AppShell({
  initialSettings,
  initialLists,
  starterMovies = [],
}: AppShellProps) {
  const [activeTab, setActiveTab] = useState<Tab>("curate");
  const [settings, setSettings] = useState<AppSettings | null>(initialSettings);
  const [savedLists, setSavedLists] = useState<MovieListSummary[]>(initialLists);

  // Seed & curation parameters
  const [selectedSeed, setSelectedSeed] = useState<TmdbSearchMovie | null>(null);
  const [seedDetails, setSeedDetails] = useState<CuratedMovie | null>(null);
  const [vibePrompt, setVibePrompt] = useState("");
  const [requestedCount, setRequestedCount] = useState<8 | 12 | 16>(12);
  const [curating, setCurating] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // Draft review state
  const [recommendations, setRecommendations] = useState<CuratedMovie[]>([]);
  const [removedIds, setRemovedIds] = useState<Set<number>>(new Set());
  const [includeSeed, setIncludeSeed] = useState(false);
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
    movies: Array<{ imdbId: string; tmdbId: number }>;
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
    if (initialSettings) return;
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
  }, [initialSettings]);

  const keptMovies = useMemo(() => {
    const activeRecs = recommendations.filter((m) => !removedIds.has(m.tmdbId));
    if (includeSeed && seedDetails && seedDetails.imdbId.startsWith("tt")) {
      return [
        { ...seedDetails, isSeed: true },
        ...activeRecs.filter((m) => m.tmdbId !== seedDetails.tmdbId),
      ];
    }
    return activeRecs;
  }, [includeSeed, seedDetails, recommendations, removedIds]);

  const removedMovies = useMemo(
    () => recommendations.filter((m) => removedIds.has(m.tmdbId)),
    [recommendations, removedIds]
  );

  async function selectSeedMovie(movie: TmdbSearchMovie) {
    setSelectedSeed(movie);
    setSeedDetails(null);
    setRecommendations([]);
    setRemovedIds(new Set());
    setPublishedList(null);
    setSourceInfo(null);
    setError(null);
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

  async function handleCurate() {
    if (!selectedSeed) return;
    setCurating(true);
    setError(null);
    setPublishedList(null);
    setSourceInfo(null);
    setRecommendations([]);
    setRemovedIds(new Set());

    try {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seedTmdbId: selectedSeed.tmdbId,
          vibePrompt: vibePrompt.trim() || undefined,
          count: requestedCount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate recommendations");
      }

      const payload = data as RecommendResponse;
      setSeedDetails(payload.seedMovie);
      setRecommendations(payload.recommendations);
      setListTitle(payload.suggestedListTitle);
      setListDescription(
        vibePrompt.trim()
          ? `Curated from ${payload.seedMovie.title} — ${vibePrompt.trim()}`
          : `Curated similar movies inspired by ${payload.seedMovie.title} (${payload.seedMovie.releaseYear}).`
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

  async function handleGenerateMore() {
    if (!selectedSeed) return;
    setLoadingMore(true);
    setError(null);
    try {
      const excludeTmdbIds = recommendations.map((m) => m.tmdbId);
      const excludeTitles = [
        selectedSeed.title,
        ...recommendations.map((m) => m.title),
      ];

      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seedTmdbId: selectedSeed.tmdbId,
          vibePrompt: vibePrompt.trim() || undefined,
          count: 8,
          excludeTmdbIds,
          excludeTitles,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to fetch more picks");

      const payload = data as RecommendResponse;
      const existingIds = new Set(recommendations.map((m) => m.tmdbId));
      const fresh = payload.recommendations.filter(
        (m) => !existingIds.has(m.tmdbId) && m.tmdbId !== selectedSeed.tmdbId
      );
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
    if (
      recommendations.some((m) => m.tmdbId === movie.tmdbId) ||
      (includeSeed && seedDetails?.tmdbId === movie.tmdbId)
    ) {
      setRemovedIds((prev) => {
        const next = new Set(prev);
        next.delete(movie.tmdbId);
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
        body: JSON.stringify({ tmdbId: movie.tmdbId }),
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

  function toggleRemoveMovie(tmdbId: number) {
    setRemovedIds((prev) => {
      const next = new Set(prev);
      if (next.has(tmdbId)) next.delete(tmdbId);
      else next.add(tmdbId);
      return next;
    });
  }

  function moveActiveMovie(tmdbId: number, delta: number) {
    const activeOrder = recommendations.filter((m) => !removedIds.has(m.tmdbId));
    const idx = activeOrder.findIndex((m) => m.tmdbId === tmdbId);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= activeOrder.length) return;

    const swapTargetId = activeOrder[targetIdx].tmdbId;
    const fullIdxA = recommendations.findIndex((m) => m.tmdbId === tmdbId);
    const fullIdxB = recommendations.findIndex((m) => m.tmdbId === swapTargetId);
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

    const activeOrder = recommendations.filter((m) => !removedIds.has(m.tmdbId));
    const moved = activeOrder[dragIndex];
    if (!moved) return;

    activeOrder.splice(dragIndex, 1);
    activeOrder.splice(targetActiveIdx, 0, moved);

    const removed = recommendations.filter((m) => removedIds.has(m.tmdbId));
    setRecommendations([...activeOrder, ...removed]);
    setDragIndex(null);
    setDragOverIndex(null);
  }

  async function handlePublishList() {
    if (keptMovies.length === 0) {
      setError("Keep at least one movie before saving to Nuvio.");
      return;
    }
    const finalTitle = listTitle.trim() || `If You Loved ${selectedSeed?.title ?? "This"}`;

    setSavingList(true);
    setError(null);
    try {
      const res = await fetch("/api/lists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: finalTitle,
          description: listDescription.trim(),
          seedTmdbId: seedDetails?.tmdbId ?? selectedSeed?.tmdbId ?? null,
          seedTitle: seedDetails?.title ?? selectedSeed?.title ?? null,
          seedYear: seedDetails?.releaseYear ?? selectedSeed?.releaseYear ?? null,
          seedPosterUrl: seedDetails?.posterUrl ?? selectedSeed?.posterUrl ?? null,
          vibePrompt: vibePrompt.trim() || null,
          items: keptMovies,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to publish list");

      const created = data.list as MovieListDetail;
      setPublishedList(created);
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
    () => recommendations.filter((m) => !removedIds.has(m.tmdbId)),
    [recommendations, removedIds]
  );

  const hasDraft = recommendations.length > 0;
  const seedPoster = seedDetails?.posterUrl ?? selectedSeed?.posterUrl ?? null;
  const seedBackdrop =
    seedDetails?.backdropUrl ?? selectedSeed?.backdropUrl ?? null;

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
              src="/cinephind-logo.png"
              alt="Cinephind logo"
              className="brand-logo-img"
            />
            <div className="brand-text">
              <span className="brand-name">Cinephind</span>
              <span className="brand-sub">Nuvio Cinema Curator</span>
            </div>
          </button>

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
              <Library size={14} /> My Nuvio Lists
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
                    — {publishedList.items.length} movies synced to your addon.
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
                  <img
                    src="/cinephind-logo.png"
                    alt="Cinephind"
                    className="hero-emblem"
                  />
                  <h1 className="hero-title">
                    One film in. Your next obsession, found.
                  </h1>
                  <p className="hero-subtitle">
                    Drop in a movie you loved. Cinephind curates deeply similar
                    films with IMDb &amp; Rotten Tomatoes scores so you can refine
                    the lineup and send it straight to Nuvio on your Nvidia Shield.
                  </p>
                </>
              ) : null}

              <MovieSearchBox
                id="seed-movie-search"
                placeholder={
                  selectedSeed
                    ? "Switch to a different seed movie..."
                    : "Type a movie title (e.g. Inception, Prisoners, Parasite)…"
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
                          {seedDetails?.runtimeMinutes ? (
                            <span>· {seedDetails.runtimeMinutes} min</span>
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
                        Change Movie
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
                        <span className="control-label">Movies</span>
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

                      <button
                        type="button"
                        className="btn btn-primary btn-lg"
                        onClick={handleCurate}
                        disabled={curating}
                      >
                        {curating ? (
                          <>
                            <Loader2 size={16} className="spin" /> Curating…
                          </>
                        ) : (
                          <>
                            <Sparkles size={16} />{" "}
                            {hasDraft ? "Re-curate List" : "Curate Similar Movies"}
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {sourceInfo?.warning ? (
              <div className="notice-banner notice-info">
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <Sparkles size={15} color="#e5a93b" style={{ flexShrink: 0 }} />
                  <span>{sourceInfo.warning}</span>
                </div>
                {sourceInfo.warning.includes("Vercel AI Gateway") ? (
                  <a
                    href="https://vercel.com/starseed64/~/ai-gateway"
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-secondary btn-sm"
                  >
                    Activate AI Credits
                  </a>
                ) : null}
              </div>
            ) : null}

            {curating ? (
              <div>
                <div className="section-label">
                  Curating similar films &amp; verifying IMDb / Rotten Tomatoes scores…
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

                  <div className="review-toolbar">
                    <div className="toolbar-left">
                      <span className="count-summary">
                        <strong>{keptMovies.length}</strong> movie
                        {keptMovies.length === 1 ? "" : "s"} kept
                        {removedMovies.length > 0
                          ? ` · ${removedMovies.length} removed`
                          : ""}
                      </span>

                      {sourceInfo?.source === "ai" ? (
                        <span className="status-pill synced">
                          AI Curated · Verified on TMDB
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
                        <Plus size={14} /> Add Movie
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
                          placeholder="Search TMDB to add any movie manually…"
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
                  Review your lineup · drag cards or use arrows to reorder
                </div>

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
                        <span className="card-tag">Seed Movie</span>
                        <h3 className="card-title">{seedDetails.title}</h3>
                        <div className="card-sub">
                          {seedDetails.releaseYear || "TBA"}
                          {seedDetails.runtimeMinutes
                            ? ` · ${seedDetails.runtimeMinutes}m`
                            : ""}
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

                  {activeRecommendations.map((movie, idx) => {
                    const displayRank =
                      (includeSeed && seedDetails?.imdbId ? 2 : 1) + idx;
                    return (
                      <article
                        key={movie.tmdbId}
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
                          dragIndex === idx ? "dragging" : ""
                        } ${dragOverIndex === idx ? "drag-over" : ""}`}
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
                          <div className="card-actions-overlay">
                            <button
                              type="button"
                              className="icon-btn remove"
                              onClick={() => toggleRemoveMovie(movie.tmdbId)}
                              aria-label={`Remove ${movie.title}`}
                              title="Remove from list"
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
                            {movie.runtimeMinutes
                              ? ` · ${movie.runtimeMinutes}m`
                              : ""}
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
                                onClick={() => moveActiveMovie(movie.tmdbId, -1)}
                                aria-label={`Move ${movie.title} earlier`}
                                title="Move earlier"
                              >
                                <ArrowLeft size={13} />
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                disabled={idx === activeRecommendations.length - 1}
                                onClick={() => moveActiveMovie(movie.tmdbId, 1)}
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
                  })}
                </div>

                {removedMovies.length > 0 ? (
                  <>
                    <div className="section-label">
                      Removed picks ({removedMovies.length}) — click restore to add back
                    </div>
                    <div className="movie-grid">
                      {removedMovies.map((movie) => (
                        <article
                          key={`removed-${movie.tmdbId}`}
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
                            </div>
                            <div className="card-footer">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                style={{ width: "100%" }}
                                onClick={() => toggleRemoveMovie(movie.tmdbId)}
                              >
                                <RotateCcw size={13} /> Restore to List
                              </button>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  </>
                ) : null}

                <div className="publish-bar">
                  <div className="publish-summary">
                    <span className="publish-title">
                      {listTitle.trim() || `If You Loved ${selectedSeed?.title}`}
                    </span>
                    <span className="publish-meta">
                      {keptMovies.length} verified movie
                      {keptMovies.length === 1 ? "" : "s"} ready for Nuvio Player
                    </span>
                  </div>
                  <div className="publish-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={keptMovies.length === 0}
                      onClick={() =>
                        setPushModalData({
                          listTitle:
                            listTitle.trim() ||
                            `If You Loved ${selectedSeed?.title ?? ""}`,
                          movies: keptMovies.map((m) => ({
                            imdbId: m.imdbId,
                            tmdbId: m.tmdbId,
                          })),
                        })
                      }
                    >
                      <Send size={14} /> Push to MDBList
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={savingList || keptMovies.length === 0}
                      onClick={handlePublishList}
                    >
                      {savingList ? (
                        <>
                          <Loader2 size={15} className="spin" /> Publishing…
                        </>
                      ) : (
                        <>
                          <Check size={16} /> Save &amp; Publish to Nuvio
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </>
            ) : null}
          </>
        ) : activeTab === "lists" ? (
          <MyListsView
            lists={savedLists}
            onRefreshLists={refreshLists}
            onOpenPushModal={(payload) => setPushModalData(payload)}
            onStartCurating={() => setActiveTab("curate")}
          />
        ) : (
          <NuvioSetupView
            settings={settings}
            onSettingsUpdated={(updated) => setSettings(updated)}
          />
        )}
      </main>

      <footer className="app-footer">
        Cinephind · Powered by TMDB, OMDb, MDBList &amp; Vercel AI Gateway ·
        Synced live to Nuvio Player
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
    </div>
  );
}
