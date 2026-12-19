import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  attachOwnerCookie,
  clearOwnerCookie,
  deleteAiVaultConfig,
  getPublicAiStatus,
  sanitizeAiError,
  saveAiVaultConfig,
} from "@/lib/ai-vault";

const SaveConfigSchema = z.object({
  provider: z.enum(["google", "openai", "anthropic", "openai-compatible"]),
  model: z.string().min(1).max(120),
  baseUrl: z.string().max(300).nullable().optional(),
  apiKey: z.string().max(400).optional(),
  ownerPin: z.string().max(100).optional(),
  currentPin: z.string().max(100).optional(),
  requirePinForAi: z.boolean().optional(),
  verifyConnection: z.boolean().optional(),
});

const DeleteConfigSchema = z.object({
  pin: z.string().max(100).optional(),
});

export async function GET() {
  try {
    const status = await getPublicAiStatus();
    return NextResponse.json({ status }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("AI config GET error:", err);
    return NextResponse.json(
      { error: "Failed to read AI connection status" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = SaveConfigSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid AI configuration payload" },
        { status: 400 }
      );
    }

    const { status, sessionVersion } = await saveAiVaultConfig(parsed.data);
    const res = NextResponse.json({ status });
    attachOwnerCookie(res, sessionVersion);
    return res;
  } catch (err) {
    const msg = sanitizeAiError(
      err instanceof Error ? err.message : "Failed to save AI configuration"
    );
    if (msg === "OWNER_AUTH_REQUIRED") {
      return NextResponse.json(
        { error: "Owner PIN unlock is required before modifying the stored AI key." },
        { status: 401 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    let pin: string | undefined;
    try {
      const body = await req.json();
      const parsed = DeleteConfigSchema.safeParse(body);
      if (parsed.success) pin = parsed.data.pin;
    } catch {
      // empty body is allowed if owner cookie is valid
    }

    await deleteAiVaultConfig(pin);
    const status = await getPublicAiStatus();
    const res = NextResponse.json({ status });
    clearOwnerCookie(res);
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to remove AI key";
    if (msg === "OWNER_AUTH_REQUIRED") {
      return NextResponse.json(
        { error: "Owner PIN is required to remove the stored AI key." },
        { status: 401 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
