import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachOwnerCookie, verifyAndUnlockVault } from "@/lib/ai-vault";

const UnlockSchema = z.object({
  pin: z.string().min(1).max(100),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = UnlockSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please enter your Owner PIN." },
        { status: 400 }
      );
    }

    const result = await verifyAndUnlockVault(parsed.data.pin);
    if (!result.ok || !result.sessionVersion) {
      return NextResponse.json(
        { error: "Incorrect Owner PIN." },
        { status: 401 }
      );
    }

    const res = NextResponse.json({ status: result.status });
    attachOwnerCookie(res, result.sessionVersion);
    return res;
  } catch (err) {
    console.error("Unlock AI vault error:", err);
    return NextResponse.json(
      { error: "Failed to verify Owner PIN" },
      { status: 500 }
    );
  }
}
