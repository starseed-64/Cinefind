import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ensureUserSettings } from "@/lib/supabase";
import { createSupabaseAuthServerClient } from "@/lib/supabase-auth";

const SignupSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8, "Password must be at least 8 characters.").max(200),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = SignupSchema.safeParse(body);
    if (!parsed.success) {
      const firstErr =
        parsed.error.issues[0]?.message ||
        "Please enter a valid email and password (min 8 characters).";
      return NextResponse.json({ error: firstErr }, { status: 400 });
    }

    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    const proto = req.headers.get("x-forwarded-proto") || "https";
    const origin = host ? `${proto}://${host}` : req.nextUrl.origin;

    const supabase = await createSupabaseAuthServerClient();
    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email.trim().toLowerCase(),
      password: parsed.data.password,
      options: {
        emailRedirectTo: `${origin}/auth/confirm`,
      },
    });

    if (error) {
      return NextResponse.json(
        { error: error.message || "Could not create account." },
        { status: 400 }
      );
    }

    if (data.session && data.user) {
      await ensureUserSettings(data.user.id, data.user.email ?? null);
      return NextResponse.json({
        ok: true,
        needsConfirmation: false,
        user: { id: data.user.id, email: data.user.email ?? null },
      });
    }

    return NextResponse.json({
      ok: true,
      needsConfirmation: true,
      message: "Check your email to confirm your account, then sign in.",
    });
  } catch (err) {
    console.error("Signup error:", err);
    return NextResponse.json(
      { error: "Failed to create account." },
      { status: 500 }
    );
  }
}
