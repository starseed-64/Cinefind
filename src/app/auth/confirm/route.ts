import type { EmailOtpType } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { ensureUserSettings } from "@/lib/supabase";
import { createSupabaseAuthServerClient } from "@/lib/supabase-auth";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  const redirectTo = request.nextUrl.clone();
  redirectTo.searchParams.delete("code");
  redirectTo.searchParams.delete("token_hash");
  redirectTo.searchParams.delete("type");

  try {
    const supabase = await createSupabaseAuthServerClient();

    if (code) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error && data.user) {
        await ensureUserSettings(data.user.id, data.user.email ?? null);
        redirectTo.pathname = "/";
        return NextResponse.redirect(redirectTo);
      }
      if (error && /code verifier|pkce/i.test(error.message ?? "")) {
        // Cross-device email confirmation: Supabase already verified the email before redirecting here.
        redirectTo.pathname = "/login";
        redirectTo.searchParams.set("confirmed", "1");
        return NextResponse.redirect(redirectTo);
      }
    } else if (tokenHash && type) {
      const { data, error } = await supabase.auth.verifyOtp({
        type,
        token_hash: tokenHash,
      });
      if (!error && data.user) {
        await ensureUserSettings(data.user.id, data.user.email ?? null);
        redirectTo.pathname = "/";
        return NextResponse.redirect(redirectTo);
      }
    }
  } catch (err) {
    console.error("Auth confirm error:", err);
  }

  redirectTo.pathname = "/login";
  redirectTo.searchParams.set("error", "confirmation_failed");
  return NextResponse.redirect(redirectTo);
}
