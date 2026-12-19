import { NextResponse } from "next/server";
import { createSupabaseAuthServerClient } from "@/lib/supabase-auth";

export async function POST() {
  try {
    const supabase = await createSupabaseAuthServerClient();
    await supabase.auth.signOut();
  } catch (err) {
    console.error("Sign out error:", err);
  }

  const res = NextResponse.json({ ok: true });
  const clearOpts = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
  };
  res.cookies.set("cinephind_session", "", clearOpts);
  res.cookies.set("cinephind_owner", "", clearOpts);
  return res;
}
