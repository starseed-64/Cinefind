import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { getPublicAiStatus } from "@/lib/ai-vault";
import { isCurrentSessionAuthenticated } from "@/lib/app-auth";
import { getAppSettings, listMovieLists } from "@/lib/supabase";
import { getBasicMovieWithImdbId } from "@/lib/tmdb";
import type { TmdbSearchMovie } from "@/lib/types";

export const dynamic = "force-dynamic";

const STARTER_TMDB_IDS = [
  27205, // Inception
  146233, // Prisoners
  335984, // Blade Runner 2049
  496243, // Parasite
  329865, // Arrival
];

export default async function HomePage() {
  if (!(await isCurrentSessionAuthenticated())) {
    redirect("/login");
  }

  let initialSettings = null;
  let initialLists = null;
  let initialAiStatus = null;
  let starterMovies: TmdbSearchMovie[] = [];

  try {
    const [settings, lists, aiStatus, starters] = await Promise.all([
      getAppSettings(),
      listMovieLists(),
      getPublicAiStatus(),
      Promise.allSettled(
        STARTER_TMDB_IDS.map((id) => getBasicMovieWithImdbId(id))
      ),
    ]);
    initialSettings = settings;
    initialLists = lists;
    initialAiStatus = aiStatus;
    starterMovies = starters
      .filter(
        (
          res
        ): res is PromiseFulfilledResult<
          NonNullable<Awaited<ReturnType<typeof getBasicMovieWithImdbId>>>
        > => res.status === "fulfilled" && res.value !== null
      )
      .map((res) => ({
        tmdbId: res.value.tmdbId,
        title: res.value.title,
        originalTitle: res.value.title,
        releaseYear: res.value.releaseYear,
        posterUrl: res.value.posterUrl,
        backdropUrl: res.value.backdropUrl,
        overview: res.value.overview,
        tmdbRating: res.value.tmdbRating,
        voteCount: 0,
      }));
  } catch (err) {
    console.error("Initial SSR load error:", err);
  }

  return (
    <AppShell
      initialSettings={initialSettings}
      initialLists={initialLists ?? []}
      initialAiStatus={initialAiStatus}
      starterMovies={starterMovies}
    />
  );
}
