"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  RefreshCw,
  Send,
  X,
} from "lucide-react";
import type { MdblistUserList, MediaType } from "@/lib/types";

interface MdblistPushModalProps {
  listId?: string;
  listTitle: string;
  movies: Array<{ imdbId: string; tmdbId: number; mediaType?: MediaType }>;
  onClose: () => void;
  onSynced?: (targetLabel: string) => void;
}

interface PushResultState {
  targetLabel: string;
  added: number;
  existing: number;
  notFound: number;
}

export function MdblistPushModal({
  listId,
  listTitle,
  movies,
  onClose,
  onSynced,
}: MdblistPushModalProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [staticLists, setStaticLists] = useState<MdblistUserList[]>([]);
  const [dynamicLists, setDynamicLists] = useState<MdblistUserList[]>([]);
  const [selectedTarget, setSelectedTarget] = useState<"watchlist" | number>(
    "watchlist"
  );
  const [pushing, setPushing] = useState(false);
  const [result, setResult] = useState<PushResultState | null>(null);

  const loadLists = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/mdblist/lists", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to fetch MDBList lists");
      setStaticLists(data.staticLists ?? []);
      setDynamicLists(data.dynamicLists ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect to MDBList");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/mdblist/lists", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to fetch MDBList lists");
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        setStaticLists(data.staticLists ?? []);
        setDynamicLists(data.dynamicLists ?? []);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Could not connect to MDBList"
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handlePush() {
    setPushing(true);
    setError(null);
    try {
      const isWatchlist = selectedTarget === "watchlist";
      const chosenList = !isWatchlist
        ? staticLists.find((l) => l.id === selectedTarget)
        : undefined;

      const res = await fetch("/api/mdblist/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target: isWatchlist ? "watchlist" : "static-list",
          mdblistListId: isWatchlist ? undefined : selectedTarget,
          mdblistListName: chosenList?.name,
          listId,
          movies,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Push failed");

      setResult({
        targetLabel: data.targetLabel,
        added: (data.added?.movies ?? 0) + (data.added?.shows ?? 0),
        existing: (data.existing?.movies ?? 0) + (data.existing?.shows ?? 0),
        notFound: (data.notFound?.movies ?? 0) + (data.notFound?.shows ?? 0),
      });
      onSynced?.(data.targetLabel);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Push to MDBList failed");
    } finally {
      setPushing(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mdblist-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <h2 id="mdblist-modal-title" className="modal-title">
              Push to MDBList
            </h2>
            <p className="panel-desc" style={{ marginTop: 4 }}>
              Send <strong>{movies.length}</strong> movie
              {movies.length === 1 ? "" : "s"} from &ldquo;{listTitle}&rdquo; to
              your MDBList account for Nuvio Library sync.
            </p>
          </div>
          <button
            type="button"
            className="search-clear-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {result ? (
          <div className="notice-banner notice-success" style={{ marginBottom: 0 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
              <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Synced to {result.targetLabel}</strong>
                <div style={{ fontSize: 12.5, marginTop: 4 }}>
                  {result.added} added · {result.existing} already present
                  {result.notFound > 0 ? ` · ${result.notFound} not found` : ""}
                </div>
              </div>
            </div>
          </div>
        ) : loading ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              padding: "28px 0",
              color: "var(--text-secondary)",
              fontSize: 13.5,
            }}
          >
            <Loader2 size={18} className="spin" /> Loading your MDBList lists…
          </div>
        ) : (
          <>
            {error ? (
              <div className="notice-banner notice-error" style={{ marginBottom: 0 }}>
                {error}
              </div>
            ) : null}

            <div className="target-list">
              <button
                type="button"
                className={`target-option ${
                  selectedTarget === "watchlist" ? "selected" : ""
                }`}
                onClick={() => setSelectedTarget("watchlist")}
              >
                <div>
                  <div className="target-option-name">MDBList Watchlist</div>
                  <div className="target-option-meta">
                    Always synced with Nuvio Library when MDBList is enabled
                  </div>
                </div>
                <span className="status-pill synced">Recommended</span>
              </button>

              {staticLists.map((list) => (
                <button
                  key={list.id}
                  type="button"
                  className={`target-option ${
                    selectedTarget === list.id ? "selected" : ""
                  }`}
                  onClick={() => setSelectedTarget(list.id)}
                >
                  <div>
                    <div className="target-option-name">{list.name}</div>
                    <div className="target-option-meta">
                      Static list · {list.items} item{list.items === 1 ? "" : "s"}
                      {list.private ? " · Private" : " · Public"}
                    </div>
                  </div>
                  <span className="status-pill live">Writable</span>
                </button>
              ))}
            </div>

            {staticLists.length === 0 ? (
              <div className="notice-banner notice-info" style={{ marginBottom: 0 }}>
                <div style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                  No static lists found on MDBList yet
                  {dynamicLists.length > 0
                    ? ` (your ${dynamicLists.length} existing list${
                        dynamicLists.length === 1 ? " is" : "s are"
                      } dynamic filter lists, which cannot accept manual adds via API).`
                    : "."}{" "}
                  MDBList&rsquo;s API cannot create brand-new static lists remotely,
                  so you can push to your <strong>Watchlist</strong> right now, or
                  create a static list on MDBList and click Refresh.
                </div>
                <div style={{ display: "flex", gap: 8, width: "100%" }}>
                  <a
                    href="https://mdblist.com/lists/"
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-secondary btn-sm"
                  >
                    Open mdblist.com <ExternalLink size={13} />
                  </a>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={loadLists}
                  >
                    <RefreshCw size={13} /> Refresh lists
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  Want a separate static list? Create it on mdblist.com first.
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={loadLists}
                >
                  <RefreshCw size={12} /> Refresh
                </button>
              </div>
            )}
          </>
        )}

        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {result ? "Done" : "Cancel"}
          </button>
          {!result ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handlePush}
              disabled={pushing || loading || movies.length === 0}
            >
              {pushing ? (
                <>
                  <Loader2 size={15} className="spin" /> Pushing…
                </>
              ) : (
                <>
                  <Send size={14} /> Push {movies.length} Movie
                  {movies.length === 1 ? "" : "s"}
                </>
              )}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
