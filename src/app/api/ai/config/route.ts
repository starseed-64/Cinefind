import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  activateAiConnection,
  attachOwnerCookie,
  clearOwnerCookie,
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
  ownerPin: z.string().max(100).optional(),
  currentPin: z.string().max(100).optional(),
  requirePinForAi: z.boolean().optional(),
  verifyConnection: z.boolean().optional(),
});

const ActivateConfigSchema = z.object({
  connectionId: z.string().uuid().optional(),
  requirePinForAi: z.boolean().optional(),
  ownerPin: z.string().max(100).optional(),
  currentPin: z.string().max(100).optional(),
});

const DeleteConfigSchema = z.object({
  connectionId: z.string().uuid().optional(),
  pin: z.string().max(100).optional(),
});

export async function GET() {
  try {
    const status = await getPublicAiStatus();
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
    const { status, sessionVersion } = await saveAiVaultConfig(parsed.data);
    const res = NextResponse.json({ status });
    attachOwnerCookie(res, sessionVersion);
    return res;
  } catch (err) {
    const msg = sanitizeAiError(
      err instanceof Error ? err.message : "Failed to save AI configuration",
      rawKey
    );
    if (msg === "OWNER_AUTH_REQUIRED") {
      return NextResponse.json(
        { error: "Owner PIN unlock is required before modifying stored AI keys." },
        { status: 401 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = ActivateConfigSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid AI connection selection payload" },
        { status: 400 }
      );
    }

    const { status, sessionVersion } = await activateAiConnection(parsed.data);
    const res = NextResponse.json({ status });
    attachOwnerCookie(res, sessionVersion);
    return res;
  } catch (err) {
    const msg = sanitizeAiError(
      err instanceof Error ? err.message : "Failed to switch AI connection"
    );
    if (msg === "OWNER_AUTH_REQUIRED") {
      return NextResponse.json(
        { error: "Owner PIN unlock is required before switching AI providers." },
        { status: 401 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    let opts: { connectionId?: string; pin?: string } = {};
    try {
      const body = await req.json();
      const parsed = DeleteConfigSchema.safeParse(body);
      if (parsed.success) opts = parsed.data;
    } catch {
      // empty body is allowed if owner cookie is valid
    }

    const result = await deleteAiVaultConfig(opts);
    const res = NextResponse.json({ status: result.status });
    if (result.clearedAll) {
      clearOwnerCookie(res);
    }
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to remove AI key";
    if (msg === "OWNER_AUTH_REQUIRED") {
      return NextResponse.json(
        { error: "Owner PIN is required to remove stored AI keys." },
        { status: 401 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
