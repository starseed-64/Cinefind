"use client";

import { useState } from "react";
import { Loader2, Lock } from "lucide-react";

interface LoginFormProps {
  configured: boolean;
  nextPath: string;
}

export function LoginForm({ configured, nextPath }: LoginFormProps) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    configured
      ? null
      : "APP_PASSWORD is not configured on the server. Add APP_PASSWORD in Vercel project settings and redeploy."
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!configured || !password) return;
    setBusy(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Incorrect password.");
      }
      window.location.assign(nextPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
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
        <p className="login-subtitle">Private Movie Curator</p>

        {error ? (
          <div className="notice-banner notice-error" style={{ width: "100%", marginBottom: 0 }}>
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="login-form">
          <div className="control-group" style={{ width: "100%" }}>
            <label htmlFor="app-password" className="control-label">
              Password
            </label>
            <input
              id="app-password"
              type="password"
              className="text-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password…"
              autoComplete="current-password"
              disabled={!configured || busy}
              autoFocus
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary btn-lg"
            style={{ width: "100%", justifyContent: "center" }}
            disabled={!configured || busy || !password}
          >
            {busy ? (
              <>
                <Loader2 size={16} className="spin" /> Unlocking…
              </>
            ) : (
              <>
                <Lock size={15} /> Unlock Cinephind
              </>
            )}
          </button>
        </form>
      </div>
    </main>
  );
}
