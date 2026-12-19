import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { curateSimilarMovies } from "@/lib/ai-curator";

export const maxDuration = 60;

const RecommendBodySchema = z.object({
  seedTmdbId: z.number().int().positive(),
  vibePrompt: z.string().max(400).optional(),
  count: z.number().int().min(4).max(20).optional(),
  excludeTmdbIds: z.array(z.number().int().positive()).max(100).optional(),
  excludeTitles: z.array(z.string().max(200)).max(100).optional(),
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

    const result = await curateSimilarMovies(parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    console.error("Recommend error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to generate movie recommendations",
      },
      { status: 500 }
    );
  }
}
