import { AppShell } from "@/components/AppShell";
import { getAppSettings, listMovieLists } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let initialSettings = null;
  let initialLists = null;

  try {
    const [settings, lists] = await Promise.all([
      getAppSettings(),
      listMovieLists(),
    ]);
    initialSettings = settings;
    initialLists = lists;
  } catch (err) {
    console.error("Initial SSR load error:", err);
  }

  return (
    <AppShell
      initialSettings={initialSettings}
      initialLists={initialLists ?? []}
    />
  );
}
