import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  deleteMovieList,
  getMovieListById,
  updateMovieList,
} from "@/lib/supabase";
import { getCurrentUser } from "@/lib/supabase-auth";

const MovieItemSchema = z.object({
  tmdbId: z.number().int().positive(),
  mediaType: z.enum(["movie", "tv"]).default("movie"),
  seasonCount: z.number().int().positive().nullable().optional(),
  episodeCount: z.number().int().positive().nullable().optional(),
  imdbId: z.string().regex(/^tt\d+$/),
  title: z.string().min(1).max(200),
  releaseYear: z.string().max(10).default(""),
  posterUrl: z.string().url().nullable().default(null),
  backdropUrl: z.string().url().nullable().default(null),
  overview: z.string().max(2000).default(""),
  genres: z.array(z.string()).default([]),
  runtimeMinutes: z.number().int().positive().nullable().default(null),
  tmdbRating: z.number().min(0).max(10).nullable().default(null),
  imdbRating: z.string().max(10).nullable().default(null),
  rtScore: z.string().max(10).nullable().default(null),
  metacriticScore: z.string().max(10).nullable().default(null),
  curatorReason: z.string().max(600).default(""),
  matchTag: z.string().max(60).default(""),
  isSeed: z.boolean().default(false),
});

const PatchListSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  description: z.string().max(500).optional(),
  isActive: z.boolean().optional(),
  items: z.array(MovieItemSchema).min(1).max(100).optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  try {
    const list = await getMovieListById(user.id, id);
    if (!list) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }
    return NextResponse.json({ list });
  } catch (err) {
    console.error("Get list error:", err);
    return NextResponse.json(
      { error: "Failed to load list" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  try {
    const body = await req.json();
    const parsed = PatchListSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid update payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const updated = await updateMovieList(user.id, id, parsed.data);
    if (!updated) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }
    return NextResponse.json({ list: updated });
  } catch (err) {
    console.error("Update list error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update list" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  try {
    const deleted = await deleteMovieList(user.id, id);
    if (!deleted) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error("Delete list error:", err);
    return NextResponse.json(
      { error: "Failed to delete list" },
      { status: 500 }
    );
  }
}
