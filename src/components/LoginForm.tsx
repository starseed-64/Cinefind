"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, CheckCircle2, Loader2, LogIn, UserPlus } from "lucide-react";

interface LoginFormProps {
  nextPath: string;
  initialError?: string | null;
  initialNotice?: string | null;
}

type AuthMode = "signin" | "signup";

export function LoginForm({
  nextPath,
  initialError = null,
  initialNotice = null,
}: LoginFormProps) {
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [notice, setNotice] = useState<string | null>(initialNotice);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      const endpoint =
        mode === "signin" ? "/api/auth/login" : "/api/auth/signup";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error ||
            (mode === "signin" ? "Invalid email or password." : "Could not create account.")
        );
      }

      if (mode === "signup" && data.needsConfirmation) {
        setNotice(
          data.message || "Check your email to confirm your account, then sign in."
        );
        setBusy(false);
        setMode("signin");
        return;
      }

      window.location.assign(nextPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
      setBusy(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-card">
        <img
          src="/cinephind-logo.png"
          alt="Cinephind"
          className="login-logo"
        />
        <h1 className="login-title">Cinephind</h1>
        <p className="login-subtitle">
          Your Private Lists &amp; Encrypted AI Keys
        </p>

        <div className="segmented" style={{ width: "100%", marginBottom: 4 }}>
          <button
            type="button"
            className={`seg-btn ${mode === "signin" ? "active" : ""}`}
            style={{ flex: 1 }}
            onClick={() => {
              setMode("signin");
              setError(null);
              setNotice(null);
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`seg-btn ${mode === "signup" ? "active" : ""}`}
            style={{ flex: 1 }}
            onClick={() => {
              setMode("signup");
              setError(null);
              setNotice(null);
            }}
          >
            Create Account
          </button>
        </div>

        {error ? (
          <div className="notice-banner notice-error" style={{ width: "100%", marginBottom: 0 }}>
            {error}
          </div>
        ) : null}

        {notice ? (
          <div className="notice-banner notice-success" style={{ width: "100%", marginBottom: 0 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
              <span>{notice}</span>
            </div>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="login-form">
          <div className="control-group" style={{ width: "100%" }}>
            <label htmlFor="auth-email" className="control-label">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              className="text-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              disabled={busy}
              required
              autoFocus
            />
          </div>

          <div className="control-group" style={{ width: "100%" }}>
            <label htmlFor="auth-password" className="control-label">
              Password {mode === "signup" ? "(min 8 characters)" : ""}
            </label>
            <input
              id="auth-password"
              type="password"
              className="text-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "signup" ? "Create a strong password…" : "Enter your password…"}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              minLength={mode === "signup" ? 8 : 1}
              disabled={busy}
              required
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary btn-lg"
            style={{ width: "100%", justifyContent: "center" }}
            disabled={busy || !email.trim() || !password}
          >
            {busy ? (
              <>
                <Loader2 size={16} className="spin" />{" "}
                {mode === "signin" ? "Signing In…" : "Creating Account…"}
              </>
            ) : mode === "signin" ? (
              <>
                <LogIn size={15} /> Sign In
              </>
            ) : (
              <>
                <UserPlus size={15} /> Create Free Account
              </>
            )}
          </button>
        </form>

        <p style={{ fontSize: 12, color: "var(--text-muted)", lineHeight: 1.45 }}>
          Every account gets its own private Nuvio / Stremio addon URL, saved
          lists, and AES-256 encrypted API key vault.
        </p>

        <Link
          href="/"
          className="inline-link-btn"
          style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 2 }}
        >
          <ArrowLeft size={13} /> Continue as guest (Smart Engine)
        </Link>
      </div>
    </main>
  );
}
