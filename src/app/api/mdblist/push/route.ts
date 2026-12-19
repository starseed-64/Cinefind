import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { pushToMdblistStaticList, pushToMdblistWatchlist } from "@/lib/mdblist";
import {
  getMovieListById,
  getUserMdblistApiKey,
  markListSyncedToMdblist,
} from "@/lib/supabase";
import { getCurrentUser } from "@/lib/supabase-auth";

const PushSchema = z.object({
  target: z.enum(["watchlist", "static-list"]),
  mdblistListId: z.number().int().positive().optional(),
  mdblistListName: z.string().max(120).optional(),
  listId: z.string().uuid().optional(),
  movies: z
    .array(
      z.object({
        imdbId: z.string().regex(/^tt\d+$/),
        tmdbId: z.number().int().positive().optional(),
        mediaType: z.enum(["movie", "tv"]).optional(),
      })
    )
    .optional(),
});

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const apiKey = await getUserMdblistApiKey(user.id);
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "Add your personal MDBList API key in Nuvio & Stremio Setup to sync lists.",
        },
        { status: 400 }
      );
    }

    const body = await req.json();
    const parsed = PushSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid push payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { target, mdblistListId, mdblistListName, listId } = parsed.data;
    let movies = parsed.data.movies ?? [];

    if (movies.length === 0 && listId) {
      const savedList = await getMovieListById(user.id, listId);
      if (!savedList) {
        return NextResponse.json({ error: "List not found" }, { status: 404 });
      }
      movies = savedList.items.map((item) => ({
        imdbId: item.imdbId,
        tmdbId: item.tmdbId,
        mediaType: item.mediaType ?? "movie",
      }));
    }

    if (movies.length === 0) {
      return NextResponse.json(
        { error: "No valid movies with IMDb IDs to push" },
        { status: 400 }
      );
    }

    let result;
    let label: string;
    if (target === "watchlist") {
      result = await pushToMdblistWatchlist(apiKey, movies);
      label = "MDBList Watchlist";
    } else {
      if (!mdblistListId) {
        return NextResponse.json(
          { error: "mdblistListId is required for static-list push" },
          { status: 400 }
        );
      }
      result = await pushToMdblistStaticList(apiKey, mdblistListId, movies);
      label = mdblistListName?.trim() || `Static List #${mdblistListId}`;
    }

    if (listId) {
      await markListSyncedToMdblist(
        user.id,
        listId,
        target === "static-list" ? (mdblistListId ?? null) : null,
        label
      );
    }

    return NextResponse.json({
      success: true,
      targetLabel: label,
      ...result,
    });
  } catch (err) {
    console.error("MDBList push error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to push to MDBList",
      },
      { status: 500 }
    );
  }
}
