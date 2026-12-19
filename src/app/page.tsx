import { AppShell } from "@/components/AppShell";
import { getPublicAiStatus } from "@/lib/ai-vault";
import { getUserSettings, listMovieLists } from "@/lib/supabase";
import { getCurrentUser } from "@/lib/supabase-auth";
import { getBasicMovieWithImdbId } from "@/lib/tmdb";
import type {
  AiVaultPublicStatus,
  AppSettings,
  MovieListSummary,
  TmdbSearchMovie,
} from "@/lib/types";

export const dynamic = "force-dynamic";

const STARTER_TMDB_IDS = [
  27205, // Inception
  146233, // Prisoners
  335984, // Blade Runner 2049
  496243, // Parasite
  329865, // Arrival
];

export default async function HomePage() {
  const currentUser = await getCurrentUser();

  let initialSettings: AppSettings | null = null;
  let initialLists: MovieListSummary[] = [];
  let initialAiStatus: AiVaultPublicStatus | null = null;
  let starterMovies: TmdbSearchMovie[] = [];

  try {
    const [starters, userData] = await Promise.all([
      Promise.allSettled(
        STARTER_TMDB_IDS.map((id) => getBasicMovieWithImdbId(id))
      ),
      currentUser
        ? Promise.all([
            getUserSettings(currentUser.id, currentUser.email),
            listMovieLists(currentUser.id),
            getPublicAiStatus(currentUser.id),
          ])
        : Promise.resolve<[AppSettings | null, MovieListSummary[], AiVaultPublicStatus | null]>([
            null,
            [],
            null,
          ]),
    ]);

    [initialSettings, initialLists, initialAiStatus] = userData;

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
      initialUser={currentUser}
      initialSettings={initialSettings}
      initialLists={initialLists}
      initialAiStatus={initialAiStatus}
      starterMovies={starterMovies}
    />
  );
}
