import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBasicMovieWithImdbId } from "@/lib/tmdb";
import { fetchRatingsForImdbId } from "@/lib/ratings";
import type { CuratedMovie } from "@/lib/types";

const LookupSchema = z.object({
  tmdbId: z.number().int().positive(),
  mediaType: z.enum(["movie", "tv"]).default("movie"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = LookupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid tmdbId" }, { status: 400 });
    }

    const basic = await getBasicMovieWithImdbId(
      parsed.data.tmdbId,
      parsed.data.mediaType
    );
    if (!basic) {
      return NextResponse.json(
        { error: "Title not found or missing an IMDb ID required by Nuvio" },
        { status: 404 }
      );
    }

    const ratings = await fetchRatingsForImdbId(basic.imdbId);
    const movie: CuratedMovie = {
      ...basic,
      imdbRating: ratings.imdbRating,
      rtScore: ratings.rtScore,
      metacriticScore: ratings.metacriticScore,
      curatorReason: "Manually added to this curated list.",
      matchTag: "Manual Pick",
      isSeed: false,
    };

    return NextResponse.json({ movie });
  } catch (err) {
    console.error("Movie lookup error:", err);
    return NextResponse.json(
      { error: "Failed to look up movie details" },
      { status: 500 }
    );
  }
}
