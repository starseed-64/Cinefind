import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { curateSimilarMovies } from "@/lib/ai-curator";
import { sanitizeAiError } from "@/lib/ai-vault";
import { getCurrentUser } from "@/lib/supabase-auth";

export const maxDuration = 60;

const RecommendBodySchema = z.object({
  seedTmdbId: z.number().int().positive(),
  seedMediaType: z.enum(["movie", "tv"]).optional(),
  includeDocSeries: z.boolean().optional(),
  vibePrompt: z.string().max(400).optional(),
  qaHistory: z
    .array(
      z.object({
        question: z.string().max(400),
        selectedOptions: z.array(z.string().max(200)).max(10),
        customNote: z.string().max(400).optional(),
      })
    )
    .max(12)
    .optional(),
  refineInstruction: z.string().max(400).optional(),
  currentKeptMovies: z
    .array(
      z.object({
        title: z.string().max(200),
        year: z.string().max(10),
      })
    )
    .max(50)
    .optional(),
  count: z.number().int().min(1).max(20).optional(),
  minReleaseYear: z.number().int().min(1900).max(2030).nullable().optional(),
  maxReleaseYear: z.number().int().min(1900).max(2030).nullable().optional(),
  excludeTmdbIds: z.array(z.number().int().positive()).max(200).optional(),
  excludeKeys: z.array(z.string().max(40)).max(250).optional(),
  excludeTitles: z.array(z.string().max(200)).max(200).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = RecommendBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request parameters", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const user = await getCurrentUser();
    const result = await curateSimilarMovies({
      userId: user?.id ?? null,
      ...parsed.data,
    });
    return NextResponse.json(result);
  } catch (err) {
    const msg = sanitizeAiError(
      err instanceof Error ? err.message : "Failed to generate recommendations"
    );
    if (msg === "AI_LOCKED") {
      return NextResponse.json(
        {
          code: "AI_LOCKED",
          error:
            "Your connected AI key is locked. Enter your Owner PIN to use AI curation.",
        },
        { status: 403 }
      );
    }
    console.error("Recommend error:", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
