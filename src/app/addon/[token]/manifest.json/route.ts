import { NextRequest, NextResponse } from "next/server";
import {
  listActiveListsForAddon,
  resolveAddonContextByToken,
} from "@/lib/supabase";
import type { StremioCatalog, StremioManifest } from "@/lib/types";

const CORS_HEADERS: HeadersInit = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store, max-age=0",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;

  try {
    const addon = await resolveAddonContextByToken(token);
    if (!addon) {
      return NextResponse.json(
        { error: "Invalid addon token" },
        { status: 404, headers: CORS_HEADERS }
      );
    }

    const activeLists = await listActiveListsForAddon(addon.userId);
    const catalogs: StremioCatalog[] = [];
    const seenIds = new Set<string>();

    for (const list of activeLists) {
      if (list.itemCount <= 0) continue;
      const hasMovies = (list.movieCount ?? list.itemCount) > 0;
      const hasSeries = (list.seriesCount ?? 0) > 0;

      if (hasMovies) {
        const movieCatKey = `movie:list-${list.slug}`;
        if (!seenIds.has(movieCatKey)) {
          seenIds.add(movieCatKey);
          catalogs.push({
            type: "movie",
            id: `list-${list.slug}`,
            name: list.title,
            extra: [{ name: "skip", isRequired: false }],
          });
        }
      }

      if (hasSeries) {
        const seriesCatKey = `series:series-${list.slug}`;
        if (!seenIds.has(seriesCatKey)) {
          seenIds.add(seriesCatKey);
          catalogs.push({
            type: "series",
            id: `series-${list.slug}`,
            name: hasMovies ? `${list.title} (Series)` : list.title,
            extra: [{ name: "skip", isRequired: false }],
          });
        }
      }
    }

    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    const proto = req.headers.get("x-forwarded-proto") || "https";
    const origin = host ? `${proto}://${host}` : req.nextUrl.origin;

    const manifest: StremioManifest = {
      id: `com.cinephind.${addon.addonToken.slice(0, 10)}`,
      version: `1.2.${addon.manifestVersion}`,
      name: addon.addonName || "Cinephind Lists",
      description:
        "AI-curated movies, documentaries & docuseries from Cinephind, synced live to Nuvio Player.",
      logo: `${origin}/cinephind-logo.png`,
      resources: ["catalog"],
      types: ["movie", "series"],
      idPrefixes: ["tt"],
      catalogs,
      behaviorHints: {
        adult: false,
        p2p: false,
        configurable: false,
        configurationRequired: false,
      },
    };

    return NextResponse.json(manifest, { headers: CORS_HEADERS });
  } catch (err) {
    console.error("Manifest error:", err);
    return NextResponse.json(
      { error: "Failed to build addon manifest" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
