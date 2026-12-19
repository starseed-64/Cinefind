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
    duration: "138s",
    opacity: 0.44,
    posters: [
      "https://image.tmdb.org/t/p/w342/3bhkrj58Vtu7enYsRolD1fZdja1.jpg", // The Godfather
      "https://image.tmdb.org/t/p/w342/5maYKYzWpE68ycxGh1luu4P2LOS.jpg", // Planet Earth II (Doc Series)
      "https://image.tmdb.org/t/p/w342/ve72VxNqjGM69Uky4WTo2bK6rfq.jpg", // 2001: A Space Odyssey
      "https://image.tmdb.org/t/p/w342/gQB8Y5RCMkv2zwzFHbUJX3kAhvA.jpg", // Apocalypse Now
      "https://image.tmdb.org/t/p/w342/iVrkM4jSJw1IsOpW5jTtY5QxVqj.jpg", // Jiro Dreams of Sushi (Doc)
      "https://image.tmdb.org/t/p/w342/fa0RDkAlCec0STeMNAhPaF89q6U.jpg", // There Will Be Blood
      "https://image.tmdb.org/t/p/w342/6YmeO4pB7XTh8P8F960O1uA14JO.jpg", // Zodiac
      "https://image.tmdb.org/t/p/w342/ucM98HuBHSWmn44oiE83hIDc6VB.jpg", // Searching for Sugar Man (Doc)
      "https://image.tmdb.org/t/p/w342/9OkCLM73MIU2CrKZbqiT8Ln1wY2.jpg", // Goodfellas
      "https://image.tmdb.org/t/p/w342/8qE8NZjiP2M884baH0VoLF828Vp.jpg", // Won't You Be My Neighbor? (Doc)
      "https://image.tmdb.org/t/p/w342/vQWk5YBFWF4bZaofAbv0tShwBvQ.jpg", // Pulp Fiction
      "https://image.tmdb.org/t/p/w342/jSziioSwPVrOy9Yow3XhWIBDjq1.jpg", // Fight Club
      "https://image.tmdb.org/t/p/w342/tcKNWD6IFPPsvkpvyZ548naz0is.jpg", // 13th (Doc)
      "https://image.tmdb.org/t/p/w342/191nKfP0ehp3uIvWqgPbFmI4lv9.jpg", // Se7en
      "https://image.tmdb.org/t/p/w342/qJ2tW6WMUDux911r6m7haRef0WH.jpg", // The Dark Knight
      "https://image.tmdb.org/t/p/w342/x5azMi1KvZWbBbfjmGqpHNGqjH.jpg", // Icarus (Doc)
    ],
  },
  {
    id: "strip-2",
    depthClass: "strip-depth-2",
    direction: "right",
    duration: "154s",
    opacity: 0.50,
    posters: [
      "https://image.tmdb.org/t/p/w342/gajva2L0rPYkEWjzgFlBXCAVBE5.jpg", // Blade Runner 2049
      "https://image.tmdb.org/t/p/w342/9smEX8UP84yb2GisLwyAyQKvCWS.jpg", // Fire of Love (Doc)
      "https://image.tmdb.org/t/p/w342/6izwz7rsy95ARzTR3poZ8H6c5pp.jpg", // Dune: Part Two
      "https://image.tmdb.org/t/p/w342/yQvGrMoipbRoddT0ZR8tPoR7NfX.jpg", // Interstellar
      "https://image.tmdb.org/t/p/w342/oVf4xGGbDtwVHiKn8uTuSriY7PH.jpg", // The Last Dance (Doc Series)
      "https://image.tmdb.org/t/p/w342/pEzNVQfdzYDzVK0XqxERIw2x2se.jpg", // Arrival
      "https://image.tmdb.org/t/p/w342/dXNAPwY7VrqMAo51EKhhCJfaGb5.jpg", // The Matrix
      "https://image.tmdb.org/t/p/w342/kCk4mDFE96Mn1AYfEcbxkIiw7ND.jpg", // Blackfish (Doc)
      "https://image.tmdb.org/t/p/w342/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg", // Oppenheimer
      "https://image.tmdb.org/t/p/w342/sp5B7Tz5ttsgOLnIlCP5uEhtesI.jpg", // The Act of Killing (Doc)
      "https://image.tmdb.org/t/p/w342/Ag2B2KHKQPukjH7WutmgnnSNurZ.jpg", // The Prestige
      "https://image.tmdb.org/t/p/w342/nzlv62aC0octS5AklAiWpXLX9Z0.jpg", // Memento
      "https://image.tmdb.org/t/p/w342/zuZWpcuye25rpsiZ4XzsAvmLDHG.jpg", // Grizzly Man (Doc)
      "https://image.tmdb.org/t/p/w342/nrmXQ0zcZUL8jFLrakWc90IR8z9.jpg", // Shutter Island
      "https://image.tmdb.org/t/p/w342/j9HrX8f7GbZQm1BrBiR40uFQZSb.jpg", // Nightcrawler
      "https://image.tmdb.org/t/p/w342/1mS4rhIgHZcHIvf1beP9Av0Ui33.jpg", // Man on Wire (Doc)
    ],
  },
  {
    id: "strip-3",
    depthClass: "strip-depth-3",
    direction: "left",
    duration: "118s",
    opacity: 0.56,
    posters: [
      "https://image.tmdb.org/t/p/w342/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg", // Parasite
      "https://image.tmdb.org/t/p/w342/nZbLCbRoP6iJq5sr8daHQzjnzFh.jpg", // Senna (Doc)
      "https://image.tmdb.org/t/p/w342/uhviyknTT5cEQXbn6vWIqfM4vGm.jpg", // Prisoners
      "https://image.tmdb.org/t/p/w342/lz8vNyXeidqqOdJW9ZjnDAMb5Vr.jpg", // Sicario
      "https://image.tmdb.org/t/p/w342/v4QfYZMACODlWul9doN9RxE99ag.jpg", // Free Solo (Doc)
      "https://image.tmdb.org/t/p/w342/602vevIURmpDfzbnv5Ubi6wIkQm.jpg", // Drive
      "https://image.tmdb.org/t/p/w342/ulcAi4dKpAjHwYGS08vNyx9H6I9.jpg", // Mad Max: Fury Road
      "https://image.tmdb.org/t/p/w342/8kNwhqUGvpzWJd60O1Qvb8G6psK.jpg", // Summer of Soul (Doc)
      "https://image.tmdb.org/t/p/w342/eWdyYQreja6JGCzqHWXpWHDrrPo.jpg", // The Grand Budapest Hotel
      "https://image.tmdb.org/t/p/w342/j1NsoYYDYHnPkRr7Enqr8tlexgO.jpg", // Blue Planet II (Doc Series)
      "https://image.tmdb.org/t/p/w342/5MwkWH9tYHv3mV9OdYTMR5qreIz.jpg", // Eternal Sunshine of the Spotless Mind
      "https://image.tmdb.org/t/p/w342/k9IAS4TehZFcKi4HVByxZNPfqex.jpg", // Children of Men
      "https://image.tmdb.org/t/p/w342/xGOGjJFYYeRSoOpnhN9IHZTXIxj.jpg", // Formula 1: Drive to Survive (Doc Series)
      "https://image.tmdb.org/t/p/w342/eCOtqtfvn7mxGl6nfmq4b1exJRc.jpg", // Her
      "https://image.tmdb.org/t/p/w342/qLnfEmPrDjJfPyyddLJPkXmshkp.jpg", // Moonlight
      "https://image.tmdb.org/t/p/w342/kprB5Jj2LYQAYlqVQMEucT2vGt.jpg", // Wild Wild Country (Doc Series)
    ],
  },
  {
    id: "strip-4",
    depthClass: "strip-depth-4",
    direction: "right",
    duration: "132s",
    opacity: 0.46,
    posters: [
      "https://image.tmdb.org/t/p/w342/7fn624j5lj3xTme2SgiLCeuedmO.jpg", // Whiplash
      "https://image.tmdb.org/t/p/w342/hvTVZb7hBC8tZAGoEhH5eiMJu2B.jpg", // My Octopus Teacher (Doc)
      "https://image.tmdb.org/t/p/w342/dmJW8IAKHKxFNiUnoDR7JfsK7Rp.jpg", // Ex Machina
      "https://image.tmdb.org/t/p/w342/6d5XOczc226jECq0LIX0siKtgHR.jpg", // No Country for Old Men
      "https://image.tmdb.org/t/p/w342/qY3rk9hH6dzgDrIkonxxHBF3rp8.jpg", // The Jinx (Doc Series)
      "https://image.tmdb.org/t/p/w342/ljsZTbVsrQSqZgWeep2B1QiDKuh.jpg", // Inception
      "https://image.tmdb.org/t/p/w342/jUo8cNmU400WtZiJss45HNXlQ2e.jpg", // Spirited Away
      "https://image.tmdb.org/t/p/w342/qL0RepWSNUuZoeDXfyhqowVYhrn.jpg", // Amy (Doc)
      "https://image.tmdb.org/t/p/w342/pWDtjs568ZfOTMbURQBYuT4Qxka.jpg", // Oldboy
      "https://image.tmdb.org/t/p/w342/sy2nV3rCcJQaRK5M0NWvvTU7CBx.jpg", // Making a Murderer (Doc Series)
      "https://image.tmdb.org/t/p/w342/jcgUjx1QcupGzjntTVlnQ15lHqy.jpg", // Memories of Murder
      "https://image.tmdb.org/t/p/w342/umSVjVdbVwtx5ryCA2QXL44Durm.jpg", // Heat
      "https://image.tmdb.org/t/p/w342/esPoJNMBsgWXahv8gILIl5K6sFk.jpg", // Three Identical Strangers (Doc)
      "https://image.tmdb.org/t/p/w342/ekstpH614fwDX8DUln1a2Opz0N8.jpg", // Taxi Driver
      "https://image.tmdb.org/t/p/w342/vfrQk5IPloGg1v9Rzbh2Eg3VGyM.jpg", // Alien
      "https://image.tmdb.org/t/p/w342/gLzHl2XBtVwycl8DxdOXRHPm8G3.jpg", // Hoop Dreams (Doc)
    ],
  },
];

export function LauncherFilmstripBg() {
  return (
    <div className="filmstrip-bg" aria-hidden="true">
      <div className="filmstrip-stage">
        {FILMSTRIP_ROWS.map((row) => {
          const loopPosters = [...row.posters, ...row.posters];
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
