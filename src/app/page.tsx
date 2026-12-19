import { AppShell } from "@/components/AppShell";
import { getPublicAiStatus } from "@/lib/ai-vault";
import { getUserSettings, listMovieLists } from "@/lib/supabase";
import { getCurrentUser } from "@/lib/supabase-auth";
import type {
  AiVaultPublicStatus,
  AppSettings,
  MovieListSummary,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const currentUser = await getCurrentUser();

  let initialSettings: AppSettings | null = null;
  let initialLists: MovieListSummary[] = [];
  let initialAiStatus: AiVaultPublicStatus | null = null;

  try {
    if (currentUser) {
      [initialSettings, initialLists, initialAiStatus] = await Promise.all([
        getUserSettings(currentUser.id, currentUser.email),
        listMovieLists(currentUser.id),
        getPublicAiStatus(currentUser.id),
      ]);
    }
  } catch (err) {
    console.error("Initial SSR load error:", err);
  }

  return (
    <AppShell
      initialUser={currentUser}
      initialSettings={initialSettings}
      initialLists={initialLists}
      initialAiStatus={initialAiStatus}
    />
  );
}
