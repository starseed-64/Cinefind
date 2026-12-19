import { redirect } from "next/navigation";
import { LoginForm } from "@/components/LoginForm";
import { getCurrentUser, sanitizeNextPath } from "@/lib/supabase-auth";

export const dynamic = "force-dynamic";

interface LoginPageProps {
  searchParams: Promise<{
    next?: string | string[];
    error?: string | string[];
    confirmed?: string | string[];
  }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const rawError = Array.isArray(params.error) ? params.error[0] : params.error;
  const rawConfirmed = Array.isArray(params.confirmed)
    ? params.confirmed[0]
    : params.confirmed;
  const nextPath = sanitizeNextPath(rawNext);

  if (user) {
    redirect(nextPath);
  }

  return (
    <LoginForm
      nextPath={nextPath}
      initialError={
        rawError === "confirmation_failed"
          ? "Email confirmation link expired or was already used. Please sign in or create a new link."
          : null
      }
      initialNotice={
        rawConfirmed === "1"
          ? "Your email is confirmed! Sign in with your email and password below."
          : null
      }
    />
  );
}
