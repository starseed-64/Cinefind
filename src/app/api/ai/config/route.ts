import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/supabase-auth";
import {
  activateAiConnection,
  deleteAiVaultConfig,
  getPublicAiStatus,
  sanitizeAiError,
  saveAiVaultConfig,
} from "@/lib/ai-vault";

const SaveConfigSchema = z.object({
  connectionId: z.string().uuid().optional(),
  label: z.string().max(80).optional(),
  presetId: z.string().max(40).optional(),
  provider: z.enum(["google", "openai", "anthropic", "openai-compatible"]),
  model: z.string().min(1).max(160),
  baseUrl: z.string().max(300).nullable().optional(),
  apiKey: z.string().max(500).optional(),
  verifyConnection: z.boolean().optional(),
});

const ActivateConfigSchema = z.object({
  connectionId: z.string().uuid().optional(),
});

const DeleteConfigSchema = z.object({
  connectionId: z.string().uuid().optional(),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const status = await getPublicAiStatus(user.id);
    return NextResponse.json(
      { status },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("AI config GET error:", err);
    return NextResponse.json(
      { error: "Failed to read AI connection status" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let rawKey: string | undefined;
  try {
    const body = await req.json();
    const parsed = SaveConfigSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid AI configuration payload" },
        { status: 400 }
      );
    }

    rawKey = parsed.data.apiKey;
    const { status } = await saveAiVaultConfig(user.id, parsed.data);
    return NextResponse.json({ status });
  } catch (err) {
    const msg = sanitizeAiError(
      err instanceof Error ? err.message : "Failed to save AI configuration",
      rawKey
    );
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = await req.json();
    const parsed = ActivateConfigSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid AI connection selection payload" },
        { status: 400 }
      );
    }

    const { status } = await activateAiConnection(user.id, parsed.data);
    return NextResponse.json({ status });
  } catch (err) {
    const msg = sanitizeAiError(
      err instanceof Error ? err.message : "Failed to switch AI connection"
    );
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    let opts: { connectionId?: string } = {};
    try {
      const body = await req.json();
      const parsed = DeleteConfigSchema.safeParse(body);
      if (parsed.success) opts = parsed.data;
    } catch {
      // empty body removes all saved connections for this user
    }

    const result = await deleteAiVaultConfig(user.id, opts);
    return NextResponse.json({ status: result.status });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to remove AI key";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
