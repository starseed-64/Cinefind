"use client";

interface RatingBadgesProps {
  imdbRating?: string | null;
  rtScore?: string | null;
  metacriticScore?: string | null;
  tmdbRating?: number | null;
}

export function RatingBadges({
  imdbRating,
  rtScore,
  metacriticScore,
  tmdbRating,
}: RatingBadgesProps) {
  const hasAny = imdbRating || rtScore || metacriticScore || tmdbRating;
  if (!hasAny) return null;

  return (
    <div className="rating-row">
      {imdbRating ? (
        <span className="rating-badge imdb" title="IMDb Rating">
          <span className="label">IMDb</span>
          <span>{imdbRating}</span>
        </span>
      ) : null}
      {rtScore ? (
        <span className="rating-badge rt" title="Rotten Tomatoes Tomatometer">
          <span className="label">RT</span>
          <span>{rtScore}</span>
        </span>
      ) : null}
      {metacriticScore ? (
        <span className="rating-badge meta" title="Metascore">
          <span className="label">MC</span>
          <span>{metacriticScore}</span>
        </span>
      ) : null}
      {!imdbRating && tmdbRating ? (
        <span className="rating-badge tmdb" title="TMDB Score">
          <span className="label">TMDB</span>
          <span>{tmdbRating.toFixed(1)}</span>
        </span>
      ) : null}
    </div>
  );
}
