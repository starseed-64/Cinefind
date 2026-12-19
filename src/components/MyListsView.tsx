"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Film,
  Loader2,
  Plus,
  Save,
  Send,
  Sparkles,
  Trash2,
  Tv,
  X,
} from "lucide-react";
import {
  mediaKey,
  type CuratedMovie,
  type MediaType,
  type MovieListDetail,
  type MovieListSummary,
  type TmdbSearchMovie,
} from "@/lib/types";
import { MovieSearchBox } from "./MovieSearchBox";
import { RatingBadges } from "./RatingBadges";

interface MyListsViewProps {
  lists: MovieListSummary[];
  onRefreshLists: () => Promise<void>;
  onOpenPushModal: (payload: {
    listId: string;
    listTitle: string;
    movies: Array<{ imdbId: string; tmdbId: number; mediaType?: MediaType }>;
  }) => void;
  onLoadIntoStudio: (detail: MovieListDetail) => void;
  onStartCurating: () => void;
}

export function MyListsView({
  lists,
  onRefreshLists,
  onOpenPushModal,
  onLoadIntoStudio,
  onStartCurating,
}: MyListsViewProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);
  const [detailDraft, setDetailDraft] = useState<MovieListDetail | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftDesc, setDraftDesc] = useState("");
  const [draftItems, setDraftItems] = useState<CuratedMovie[]>([]);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [addingManual, setAddingManual] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function toggleExpand(list: MovieListSummary) {
    setError(null);
    setSuccessMsg(null);
    if (expandedId === list.id) {
      setExpandedId(null);
      setDetailDraft(null);
      return;
    }

    setExpandedId(list.id);
    setLoadingDetailId(list.id);
    try {
      const res = await fetch(`/api/lists/${list.id}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load list");
      const detail = data.list as MovieListDetail;
      setDetailDraft(detail);
      setDraftTitle(detail.title);
      setDraftDesc(detail.description);
      setDraftItems(detail.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load list");
      setExpandedId(null);
    } finally {
      setLoadingDetailId(null);
    }
  }

  async function handleToggleActive(list: MovieListSummary) {
    setTogglingId(list.id);
    setError(null);
    try {
      const res = await fetch(`/api/lists/${list.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !list.isActive }),
      });
      if (!res.ok) throw new Error("Failed to toggle visibility");
      await onRefreshLists();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update status");
    } finally {
      setTogglingId(null);
    }
  }

  function moveDraftItem(index: number, delta: number) {
    const next = [...draftItems];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setDraftItems(next);
  }

  function removeDraftItem(targetKey: string) {
    setDraftItems((prev) => prev.filter((item) => mediaKey(item) !== targetKey));
  }

  async function handleManualAdd(movie: TmdbSearchMovie) {
    const key = mediaKey(movie);
    if (draftItems.some((m) => mediaKey(m) === key)) return;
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
      setDraftItems((prev) => [...prev, data.movie as CuratedMovie]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add movie");
    } finally {
      setAddingManual(false);
    }
  }

  async function handleSaveChanges(listId: string) {
    if (!draftTitle.trim() || draftItems.length === 0) {
      setError("List title and at least one movie are required.");
      return;
    }
    setSavingId(listId);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/lists/${listId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: draftTitle.trim(),
          description: draftDesc.trim(),
          items: draftItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      setDetailDraft(data.list as MovieListDetail);
      setSuccessMsg("Changes saved and manifest version updated for Nuvio.");
      await onRefreshLists();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save list");
    } finally {
      setSavingId(null);
    }
  }

  async function handlePushSavedList(list: MovieListSummary) {
    setError(null);
    try {
      const res = await fetch(`/api/lists/${list.id}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load list movies");
      const detail = data.list as MovieListDetail;
      onOpenPushModal({
        listId: detail.id,
        listTitle: detail.title,
        movies: detail.items.map((item) => ({
          imdbId: item.imdbId,
          tmdbId: item.tmdbId,
          mediaType: item.mediaType ?? "movie",
        })),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not prepare push");
    }
  }

  async function handleOpenInStudio(list: MovieListSummary) {
    setError(null);
    setLoadingDetailId(list.id);
    try {
      const res = await fetch(`/api/lists/${list.id}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load list");
      onLoadIntoStudio(data.list as MovieListDetail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open in studio");
    } finally {
      setLoadingDetailId(null);
    }
  }

  async function handleDelete(list: MovieListSummary) {
    const ok = window.confirm(
      `Delete "${list.title}"? This removes it from your Nuvio addon immediately.`
    );
    if (!ok) return;

    setDeletingId(list.id);
    setError(null);
    try {
      const res = await fetch(`/api/lists/${list.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete list");
      if (expandedId === list.id) {
        setExpandedId(null);
        setDetailDraft(null);
      }
      await onRefreshLists();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete list");
    } finally {
      setDeletingId(null);
    }
  }

  function formatDate(iso: string) {
    return new Date(iso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h1 className="page-title">My Cinephind Lists</h1>
          <p className="page-desc">
            Every active list appears as its own catalog row in Nuvio Player on
            your Nvidia Shield.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={onStartCurating}>
          <Plus size={16} /> Curate New List
        </button>
      </div>

      {error ? (
        <div className="notice-banner notice-error">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss">
            <X size={15} />
          </button>
        </div>
      ) : null}

      {successMsg ? (
        <div className="notice-banner notice-success">
          <span>{successMsg}</span>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            aria-label="Dismiss"
          >
            <X size={15} />
          </button>
        </div>
      ) : null}

      {lists.length === 0 ? (
        <div className="empty-state">
          <Tv size={36} color="#e5a93b" />
          <h2 className="empty-title">No curated lists yet</h2>
          <p className="empty-desc">
            Search for a movie you loved, review the AI-curated recommendations,
            and save your first list to send it straight to Nuvio Player.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            style={{ marginTop: 6 }}
            onClick={onStartCurating}
          >
            Create Your First List
          </button>
        </div>
      ) : (
        <div className="lists-stack">
          {lists.map((list) => {
            const isExpanded = expandedId === list.id;
            return (
              <article key={list.id} className="saved-list-card">
                <div className="saved-list-main">
                  <div className="poster-strip">
                    {list.previewPosters.length > 0 ? (
                      list.previewPosters.map((url, idx) => (
                        <img
                          key={`${list.id}-p-${idx}`}
                          src={url}
                          alt=""
                          className="strip-poster"
                          loading="lazy"
                        />
                      ))
                    ) : (
                      <div
                        className="strip-poster"
                        style={{ display: "grid", placeItems: "center" }}
                      >
                        <Film size={18} color="#706d67" />
                      </div>
                    )}
                  </div>

                  <div className="saved-list-info">
                    <div className="saved-list-title-row">
                      <h2 className="saved-list-title">{list.title}</h2>
                      <span
                        className={`status-pill ${list.isActive ? "live" : "paused"}`}
                      >
                        {list.isActive ? "Live in Nuvio" : "Hidden"}
                      </span>
                      {list.mdblistListName ? (
                        <span className="status-pill synced">
                          MDBList: {list.mdblistListName}
                        </span>
                      ) : null}
                    </div>
                    <div className="saved-list-meta">
                      <span style={{ fontFamily: "var(--font-mono)" }}>
                        {list.itemCount} movie{list.itemCount === 1 ? "" : "s"}
                      </span>
                      {list.seedTitle ? (
                        <span>
                          Seed: {list.seedTitle}
                          {list.seedYear ? ` (${list.seedYear})` : ""}
                        </span>
                      ) : null}
                      <span>{formatDate(list.createdAt)}</span>
                    </div>
                  </div>

                  <div className="saved-list-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleOpenInStudio(list)}
                      title="Open in full visual editor to refine with AI, reorder, or add movies"
                    >
                      <Sparkles size={13} /> Open Editor
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handlePushSavedList(list)}
                    >
                      <Send size={13} /> MDBList
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={togglingId === list.id}
                      onClick={() => handleToggleActive(list)}
                    >
                      {list.isActive ? "Hide" : "Show"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => toggleExpand(list)}
                    >
                      {isExpanded ? (
                        <>
                          Close <ChevronUp size={14} />
                        </>
                      ) : (
                        <>
                          Edit <ChevronDown size={14} />
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={deletingId === list.id}
                      onClick={() => handleDelete(list)}
                      aria-label={`Delete ${list.title}`}
                    >
                      {deletingId === list.id ? (
                        <Loader2 size={13} className="spin" />
                      ) : (
                        <Trash2 size={13} />
                      )}
                    </button>
                  </div>
                </div>

                {isExpanded ? (
                  <div className="saved-list-editor">
                    {loadingDetailId === list.id ? (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          color: "var(--text-secondary)",
                          fontSize: 13.5,
                        }}
                      >
                        <Loader2 size={16} className="spin" /> Loading list movies…
                      </div>
                    ) : detailDraft ? (
                      <>
                        <div className="review-title-grid">
                          <div className="control-group">
                            <label className="control-label">List Title</label>
                            <input
                              type="text"
                              className="text-input"
                              value={draftTitle}
                              onChange={(e) => setDraftTitle(e.target.value)}
                            />
                          </div>
                          <div className="control-group">
                            <label className="control-label">Description</label>
                            <input
                              type="text"
                              className="text-input"
                              value={draftDesc}
                              onChange={(e) => setDraftDesc(e.target.value)}
                              placeholder="Optional note about this collection"
                            />
                          </div>
                        </div>

                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 12,
                          }}
                        >
                          <div style={{ flex: 1, minWidth: 240, maxWidth: 420 }}>
                            <MovieSearchBox
                              compact
                              id={`add-to-list-${list.id}`}
                              placeholder="Add another movie to this list..."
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
                              <Loader2 size={14} className="spin" /> Adding movie…
                            </span>
                          ) : null}
                        </div>

                        <div className="editor-items-list">
                          {draftItems.map((item, idx) => (
                            <div key={mediaKey(item)} className="editor-item-row">
                              <span className="editor-pos">{idx + 1}</span>
                              {item.posterUrl ? (
                                <img
                                  src={item.posterUrl}
                                  alt={item.title}
                                  className="editor-thumb"
                                  loading="lazy"
                                />
                              ) : (
                                <div className="editor-thumb" />
                              )}
                              <div className="editor-item-meta">
                                <div className="editor-item-title">
                                  {item.title}{" "}
                                  <span
                                    style={{
                                      color: "var(--text-muted)",
                                      fontWeight: 400,
                                      fontFamily: "var(--font-mono)",
                                      fontSize: 12,
                                    }}
                                  >
                                    ({item.releaseYear || "TBA"})
                                  </span>
                                  {item.mediaType === "tv" ? (
                                    <span
                                      className="media-type-pill doc-series"
                                      style={{ marginLeft: 8 }}
                                    >
                                      Series
                                    </span>
                                  ) : null}
                                </div>
                                <div className="editor-item-sub">
                                  <RatingBadges
                                    imdbRating={item.imdbRating}
                                    rtScore={item.rtScore}
                                    tmdbRating={item.tmdbRating}
                                  />
                                  {item.isSeed ? (
                                    <span className="status-pill synced">Seed</span>
                                  ) : null}
                                </div>
                              </div>
                              <div className="reorder-pair">
                                <button
                                  type="button"
                                  className="icon-btn"
                                  disabled={idx === 0}
                                  onClick={() => moveDraftItem(idx, -1)}
                                  aria-label={`Move ${item.title} up`}
                                >
                                  <ArrowUp size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="icon-btn"
                                  disabled={idx === draftItems.length - 1}
                                  onClick={() => moveDraftItem(idx, 1)}
                                  aria-label={`Move ${item.title} down`}
                                >
                                  <ArrowDown size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="icon-btn remove"
                                  onClick={() => removeDraftItem(mediaKey(item))}
                                  aria-label={`Remove ${item.title}`}
                                >
                                  <X size={14} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div
                          style={{
                            display: "flex",
                            justifyContent: "flex-end",
                            gap: 10,
                          }}
                        >
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={savingId === list.id}
                            onClick={() => handleSaveChanges(list.id)}
                          >
                            {savingId === list.id ? (
                              <>
                                <Loader2 size={14} className="spin" /> Saving…
                              </>
                            ) : (
                              <>
                                <Save size={14} /> Save Changes
                              </>
                            )}
                          </button>
                        </div>
                      </>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
