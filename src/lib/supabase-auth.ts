import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { AuthUserSummary } from "./types";

function getSupabasePublicEnv(): { url: string; key: string } {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Missing Supabase auth environment variables (SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY)"
    );
  }
  return { url, key };
}

export async function createSupabaseAuthServerClient() {
  const { url, key } = getSupabasePublicEnv();
  const cookieStore = await cookies();

  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Called from a Server Component; proxy.ts handles cookie refresh.
        }
      },
    },
  });
}

export async function getCurrentUser(): Promise<AuthUserSummary | null> {
  try {
    const supabase = await createSupabaseAuthServerClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) return null;
    return {
      id: user.id,
      email: user.email ?? null,
    };
  } catch {
    return null;
  }
}

export function sanitizeNextPath(next: string | null | undefined): string {
  if (!next || typeof next !== "string") return "/";
  const trimmed = next.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed === "/login" ||
    trimmed.startsWith("/login?")
  ) {
    return "/";
  }
  return trimmed;
}
