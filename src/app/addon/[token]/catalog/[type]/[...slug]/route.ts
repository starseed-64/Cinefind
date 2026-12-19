import { NextRequest, NextResponse } from "next/server";
import {
  getMovieListBySlugForAddon,
  resolveAddonContextByToken,
} from "@/lib/supabase";
import type { StremioMeta } from "@/lib/types";

const CORS_HEADERS: HeadersInit = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store, max-age=0",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

function parseCatalogParams(slugParts: string[]): {
  catalogId: string;
  skip: number;
} {
  const rawId = decodeURIComponent(slugParts[0] ?? "");
  const catalogId = rawId.replace(/\.json$/i, "");

  let skip = 0;
  if (slugParts[1]) {
    const rawExtra = decodeURIComponent(slugParts[1]).replace(/\.json$/i, "");
    const extraParams = new URLSearchParams(rawExtra);
    const parsedSkip = Number(extraParams.get("skip") ?? "0");
    if (Number.isFinite(parsedSkip) && parsedSkip > 0) {
      skip = Math.floor(parsedSkip);
    }
  }

  return { catalogId, skip };
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string; type: string; slug: string[] }> }
) {
  const { token, type, slug } = await context.params;

  try {
    const addon = await resolveAddonContextByToken(token);
    if (!addon) {
      return NextResponse.json(
        { error: "Invalid addon token" },
        { status: 404, headers: CORS_HEADERS }
      );
    }

    if (type !== "movie" && type !== "series") {
      return NextResponse.json({ metas: [] }, { headers: CORS_HEADERS });
    }

    const { catalogId, skip } = parseCatalogParams(slug);
    let list = null;

    if (catalogId.startsWith("list-")) {
      const listSlug = catalogId.slice("list-".length);
      list = await getMovieListBySlugForAddon(addon.userId, listSlug);
    } else if (catalogId.startsWith("series-")) {
      const listSlug = catalogId.slice("series-".length);
      list = await getMovieListBySlugForAddon(addon.userId, listSlug);
    }

    if (!list) {
      return NextResponse.json({ metas: [] }, { headers: CORS_HEADERS });
    }

    const rpdbKey = addon.rpdbApiKey;
    const useRpdb = addon.useRpdbPosters && Boolean(rpdbKey);

    const isLegacySeriesCatalog = catalogId.startsWith("series-");
    const items = isLegacySeriesCatalog
      ? list.items.filter((item) => item.mediaType === "tv")
      : list.items;
    const sliced = items.slice(skip, skip + 100);
    const metas: StremioMeta[] = sliced.map((item) => {
      const poster = useRpdb
        ? `https://api.ratingposterdb.com/${rpdbKey}/imdb/poster-default/${item.imdbId}.jpg?fallback=true`
        : (item.posterUrl ?? undefined);

      const descParts: string[] = [];
      if (item.curatorReason && !item.isSeed) {
        descParts.push(`Why it matches: ${item.curatorReason}`);
      }
      if (item.overview) {
        descParts.push(item.overview);
      }

      return {
        id: item.imdbId,
        type: item.mediaType === "tv" ? "series" : "movie",
        name: item.title,
        poster,
        posterShape: "poster",
        background: item.backdropUrl ?? undefined,
        releaseInfo: item.releaseYear || undefined,
        imdbRating:
          item.imdbRating ??
          (item.tmdbRating !== null ? String(item.tmdbRating) : undefined),
        description: descParts.join("\n\n") || undefined,
        genres: item.genres.length > 0 ? item.genres : undefined,
        runtime: item.runtimeMinutes ? `${item.runtimeMinutes} min` : undefined,
      };
    });

    return NextResponse.json({ metas }, { headers: CORS_HEADERS });
  } catch (err) {
    console.error("Catalog error:", err);
    return NextResponse.json(
      { error: "Failed to load catalog" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
