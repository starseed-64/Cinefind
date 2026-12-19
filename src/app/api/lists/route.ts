import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createMovieList, listMovieLists } from "@/lib/supabase";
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

const CreateListSchema = z.object({
  title: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
  seedTmdbId: z.number().int().positive().nullable().optional(),
  seedMediaType: z.enum(["movie", "tv"]).optional(),
  seedTitle: z.string().max(200).nullable().optional(),
  seedYear: z.string().max(10).nullable().optional(),
  seedPosterUrl: z.string().url().nullable().optional(),
  vibePrompt: z.string().max(400).nullable().optional(),
  items: z.array(MovieItemSchema).min(1).max(100),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const lists = await listMovieLists(user.id);
    return NextResponse.json({ lists });
  } catch (err) {
    console.error("List movie lists error:", err);
    return NextResponse.json(
      { error: "Failed to load saved lists" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = await req.json();
    const parsed = CreateListSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid list payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const list = await createMovieList(user.id, parsed.data);
    return NextResponse.json({ list }, { status: 201 });
  } catch (err) {
    console.error("Create list error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save list" },
      { status: 500 }
    );
  }
}
