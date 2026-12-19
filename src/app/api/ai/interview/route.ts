import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { generateDiscoveryInterview } from "@/lib/ai-curator";
import { sanitizeAiError } from "@/lib/ai-vault";
import { getCurrentUser } from "@/lib/supabase-auth";

export const maxDuration = 60;

const InterviewRequestSchema = z.object({
  seedTmdbId: z.number().int().positive(),
  seedMediaType: z.enum(["movie", "tv"]).optional(),
  includeDocSeries: z.boolean().optional(),
  round: z.number().int().min(1).max(4).optional(),
  minReleaseYear: z.number().int().min(1900).max(2030).nullable().optional(),
  maxReleaseYear: z.number().int().min(1900).max(2030).nullable().optional(),
  priorQA: z
    .array(
      z.object({
        question: z.string().max(400),
        selectedOptions: z.array(z.string().max(200)).max(10),
        customNote: z.string().max(400).optional(),
      })
    )
    .max(12)
    .optional(),
});

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      {
        code: "AUTH_REQUIRED",
        error: "Sign in and connect your own AI API key to use Guided AI Discovery.",
      },
      { status: 401 }
    );
  }
  try {
    const body = await req.json();
    const parsed = InterviewRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid interview request" },
        { status: 400 }
      );
    }

    const result = await generateDiscoveryInterview({
      userId: user.id,
      ...parsed.data,
    });
    return NextResponse.json(result);
  } catch (err) {
    const msg = sanitizeAiError(
      err instanceof Error ? err.message : "Failed to start AI interview"
    );
    if (msg === "AI_LOCKED") {
      return NextResponse.json(
        {
          code: "AI_LOCKED",
          error: "Your connected AI key is locked. Enter your Owner PIN to continue.",
        },
        { status: 403 }
      );
    }
    if (msg === "AI_UNCONFIGURED") {
      return NextResponse.json(
        {
          code: "AI_UNCONFIGURED",
          error:
            "Connect an AI API key (such as Gemini, OpenAI, or Claude) to unlock Guided AI Discovery.",
        },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
