import { redirect } from "next/navigation";
import { LoginForm } from "@/components/LoginForm";
import {
  isAppAuthConfigured,
  isCurrentSessionAuthenticated,
  sanitizeNextPath,
} from "@/lib/app-auth";

export const dynamic = "force-dynamic";

interface LoginPageProps {
  searchParams: Promise<{ next?: string | string[] }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  if (await isCurrentSessionAuthenticated()) {
    redirect("/");
  }

  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const nextPath = sanitizeNextPath(rawNext);

  return (
    <LoginForm configured={isAppAuthConfigured()} nextPath={nextPath} />
  );
}
