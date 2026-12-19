"use client";

import { useEffect, useRef, useState } from "react";
import { Film, Loader2, Search, Star, X } from "lucide-react";
import { mediaKey, type TmdbSearchMovie } from "@/lib/types";

interface MovieSearchBoxProps {
  placeholder?: string;
  compact?: boolean;
  onSelect: (movie: TmdbSearchMovie) => void;
  id?: string;
  autoFocus?: boolean;
}

export function MovieSearchBox({
  placeholder = "Start with a movie or documentary",
  compact = false,
  onSelect,
  id = "movie-search-input",
  autoFocus = false,
}: MovieSearchBoxProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<TmdbSearchMovie[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/movies/search?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error("Search failed");
        const data = (await res.json()) as { results?: TmdbSearchMovie[] };
        setResults(data.results ?? []);
        setOpen(true);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setError("Could not search movies right now.");
          setOpen(true);
        }
      } finally {
        setLoading(false);
      }
    }, 260);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function handleInputChange(next: string) {
    setQuery(next);
    if (next.trim().length < 2) {
      setResults([]);
      setLoading(false);
      setError(null);
    }
  }

  function handleChoose(movie: TmdbSearchMovie) {
    setOpen(false);
    setQuery("");
    setResults([]);
    onSelect(movie);
  }

  return (
    <div className="search-wrap" ref={wrapRef}>
      <div className={`search-input-box ${compact ? "compact" : "centered"} ${query ? "has-query" : ""}`}>
        <span className="search-icon">
          <Search size={compact ? 16 : 18} />
        </span>
        {!compact && !query ? (
          <span className="search-centered-placeholder" aria-hidden="true">
            <Search size={18} />
            <span>{placeholder}</span>
          </span>
        ) : null}
        <input
          id={id}
          type="text"
          value={query}
          onChange={(e) => handleInputChange(e.target.value)}
          onFocus={() => {
            if (results.length > 0 || error) setOpen(true);
          }}
          placeholder={compact ? placeholder : ""}
          aria-label={placeholder}
          className={`search-input ${compact ? "compact" : "centered"}`}
          autoComplete="off"
          autoFocus={autoFocus}
        />
        <span className="search-right-slot">
          {loading ? (
            <Loader2 size={16} className="spin" />
          ) : query ? (
            <button
              type="button"
              className="search-clear-btn"
              onClick={() => {
                setQuery("");
                setResults([]);
                setOpen(false);
              }}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          ) : null}
        </span>
      </div>

      {open && query.trim().length >= 2 ? (
        <div className="search-dropdown" role="listbox">
          {error ? (
            <div className="search-empty">{error}</div>
          ) : results.length === 0 && !loading ? (
            <div className="search-empty">No matching movies found.</div>
          ) : (
            results.map((movie) => (
              <button
                key={mediaKey(movie)}
                type="button"
                className="search-option"
                onClick={() => handleChoose(movie)}
                role="option"
                aria-selected="false"
              >
                {movie.posterUrl ? (
                  <img
                    src={movie.posterUrl}
                    alt={movie.title}
                    className="search-option-poster"
                    loading="lazy"
                  />
                ) : (
                  <div className="search-option-fallback">
                    <Film size={16} />
                  </div>
                )}
                <div className="search-option-meta">
                  <div className="search-option-title">{movie.title}</div>
                  <div className="search-option-sub">
                    <span>{movie.releaseYear || "TBA"}</span>
                    {movie.mediaType === "tv" ? (
                      <span className="media-type-pill doc-series">Doc Series</span>
                    ) : movie.isDocumentary ? (
                      <span className="media-type-pill doc-film">Documentary</span>
                    ) : null}
                    {movie.tmdbRating ? (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                        <Star size={11} fill="#e5a93b" color="#e5a93b" />
                        {movie.tmdbRating.toFixed(1)}
                      </span>
                    ) : null}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
