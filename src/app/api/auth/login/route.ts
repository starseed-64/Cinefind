import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  attachAppSessionCookie,
  createAppSessionToken,
  isAppAuthConfigured,
  verifyAppPassword,
} from "@/lib/app-auth";

const LoginSchema = z.object({
  password: z.string().min(1).max(200),
});

export async function POST(req: NextRequest) {
  if (!isAppAuthConfigured()) {
    return NextResponse.json(
      {
        error:
          "APP_PASSWORD is not configured on the server. Add APP_PASSWORD in Vercel project settings and redeploy.",
      },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please enter your password." },
        { status: 400 }
      );
    }

    const ok = await verifyAppPassword(parsed.data.password);
    if (!ok) {
      return NextResponse.json(
        { error: "Incorrect password." },
        { status: 401 }
      );
    }

    const token = await createAppSessionToken();
    const res = NextResponse.json({ ok: true });
    attachAppSessionCookie(res, token);
    return res;
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Failed to verify password." },
      { status: 500 }
    );
  }
}
