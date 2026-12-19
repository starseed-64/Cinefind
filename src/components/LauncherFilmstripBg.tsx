"use client";

const FILMSTRIP_ROWS: Array<{
  id: string;
  depthClass: string;
  direction: "left" | "right";
  duration: string;
  opacity: number;
  posters: string[];
}> = [
  {
    id: "strip-1",
    depthClass: "strip-depth-1",
    direction: "left",
    duration: "106s",
    opacity: 0.44,
    posters: [
      "https://image.tmdb.org/t/p/w342/3bhkrj58Vtu7enYsRolD1fZdja1.jpg", // The Godfather
      "https://image.tmdb.org/t/p/w342/ve72VxNqjGM69Uky4WTo2bK6rfq.jpg", // 2001: A Space Odyssey
      "https://image.tmdb.org/t/p/w342/gQB8Y5RCMkv2zwzFHbUJX3kAhvA.jpg", // Apocalypse Now
      "https://image.tmdb.org/t/p/w342/fa0RDkAlCec0STeMNAhPaF89q6U.jpg", // There Will Be Blood
      "https://image.tmdb.org/t/p/w342/6d5XOczc226jECq0LIX0siKtgHR.jpg", // No Country for Old Men
      "https://image.tmdb.org/t/p/w342/6YmeO4pB7XTh8P8F960O1uA14JO.jpg", // Zodiac
    ],
  },
  {
    id: "strip-2",
    depthClass: "strip-depth-2",
    direction: "right",
    duration: "118s",
    opacity: 0.50,
    posters: [
      "https://image.tmdb.org/t/p/w342/gajva2L0rPYkEWjzgFlBXCAVBE5.jpg", // Blade Runner 2049
      "https://image.tmdb.org/t/p/w342/6izwz7rsy95ARzTR3poZ8H6c5pp.jpg", // Dune: Part Two
      "https://image.tmdb.org/t/p/w342/yQvGrMoipbRoddT0ZR8tPoR7NfX.jpg", // Interstellar
      "https://image.tmdb.org/t/p/w342/pEzNVQfdzYDzVK0XqxERIw2x2se.jpg", // Arrival
      "https://image.tmdb.org/t/p/w342/dmJW8IAKHKxFNiUnoDR7JfsK7Rp.jpg", // Ex Machina
      "https://image.tmdb.org/t/p/w342/ljsZTbVsrQSqZgWeep2B1QiDKuh.jpg", // Inception
    ],
  },
  {
    id: "strip-3",
    depthClass: "strip-depth-3",
    direction: "left",
    duration: "88s",
    opacity: 0.56,
    posters: [
      "https://image.tmdb.org/t/p/w342/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg", // Parasite
      "https://image.tmdb.org/t/p/w342/uhviyknTT5cEQXbn6vWIqfM4vGm.jpg", // Prisoners
      "https://image.tmdb.org/t/p/w342/lz8vNyXeidqqOdJW9ZjnDAMb5Vr.jpg", // Sicario
      "https://image.tmdb.org/t/p/w342/602vevIURmpDfzbnv5Ubi6wIkQm.jpg", // Drive
      "https://image.tmdb.org/t/p/w342/7fn624j5lj3xTme2SgiLCeuedmO.jpg", // Whiplash
      "https://image.tmdb.org/t/p/w342/v4QfYZMACODlWul9doN9RxE99ag.jpg", // Free Solo
    ],
  },
  {
    id: "strip-4",
    depthClass: "strip-depth-4",
    direction: "right",
    duration: "102s",
    opacity: 0.46,
    posters: [
      "https://image.tmdb.org/t/p/w342/ljsZTbVsrQSqZgWeep2B1QiDKuh.jpg", // Inception
      "https://image.tmdb.org/t/p/w342/6YmeO4pB7XTh8P8F960O1uA14JO.jpg", // Zodiac
      "https://image.tmdb.org/t/p/w342/6d5XOczc226jECq0LIX0siKtgHR.jpg", // No Country for Old Men
      "https://image.tmdb.org/t/p/w342/dmJW8IAKHKxFNiUnoDR7JfsK7Rp.jpg", // Ex Machina
      "https://image.tmdb.org/t/p/w342/3bhkrj58Vtu7enYsRolD1fZdja1.jpg", // The Godfather
      "https://image.tmdb.org/t/p/w342/6izwz7rsy95ARzTR3poZ8H6c5pp.jpg", // Dune: Part Two
    ],
  },
];

export function LauncherFilmstripBg() {
  return (
    <div className="filmstrip-bg" aria-hidden="true">
      <div className="filmstrip-stage">
        {FILMSTRIP_ROWS.map((row) => {
          const loopPosters = [...row.posters, ...row.posters, ...row.posters, ...row.posters];
          return (
            <div
              key={row.id}
              className={`filmstrip-strip ${row.depthClass}`}
              style={{ opacity: row.opacity }}
            >
              <div className="filmstrip-sprockets" />
              <div className="filmstrip-viewport">
                <div
                  className={`filmstrip-track ${
                    row.direction === "right" ? "scroll-right" : "scroll-left"
                  }`}
                  style={{ animationDuration: row.duration }}
                >
                  {loopPosters.map((src, idx) => (
                    <div key={`${row.id}-${idx}`} className="filmstrip-frame">
                      <div
                        className="filmstrip-poster"
                        style={{ backgroundImage: `url("${src}")` }}
                      />
                    </div>
                  ))}
                </div>
              </div>
              <div className="filmstrip-sprockets" />
            </div>
          );
        })}
      </div>
      <div className="filmstrip-vignette" />
    </div>
  );
}
