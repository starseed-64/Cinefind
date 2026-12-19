"use client";

import { useState, useSyncExternalStore } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  RefreshCw,
  Save,
  ShieldCheck,
} from "lucide-react";
import type {
  AiVaultPublicStatus,
  AppSettings,
  StremioManifest,
} from "@/lib/types";
import { getPresetMeta } from "@/lib/ai-providers";

interface NuvioSetupViewProps {
  settings: AppSettings | null;
  aiStatus: AiVaultPublicStatus | null;
  onSettingsUpdated: (settings: AppSettings) => void;
  onOpenAiVault: () => void;
}

const emptySubscribe = () => () => {};

export function NuvioSetupView({
  settings,
  aiStatus,
  onSettingsUpdated,
  onOpenAiVault,
}: NuvioSetupViewProps) {
  const origin = useSyncExternalStore(
    emptySubscribe,
    () => window.location.origin,
    () => ""
  );
  const [copied, setCopied] = useState(false);
  const [addonNameDraft, setAddonNameDraft] = useState<string | null>(null);
  const [useRpdbDraft, setUseRpdbDraft] = useState<boolean | null>(null);
  const [mdblistKeyInput, setMdblistKeyInput] = useState("");
  const [rpdbKeyInput, setRpdbKeyInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [verifying, setVerifying] = useState(false);
  const [verifiedManifest, setVerifiedManifest] =
    useState<StremioManifest | null>(null);
  const [catalogCounts, setCatalogCounts] = useState<Record<string, number>>(
    {}
  );

  const addonName = addonNameDraft ?? settings?.addonName ?? "Cinephind Lists";
  const useRpdb = useRpdbDraft ?? settings?.useRpdbPosters ?? false;

  const manifestUrl =
    settings && origin
      ? `${origin}/addon/${settings.addonToken}/manifest.json`
      : settings
        ? `/addon/${settings.addonToken}/manifest.json`
        : "";

  async function handleCopy() {
    if (!manifestUrl) return;
    try {
      await navigator.clipboard.writeText(manifestUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy automatically. Select the URL and copy it manually.");
    }
  }

  async function handleSaveSettings(extraPatch?: {
    mdblistApiKey?: string | null;
    rpdbApiKey?: string | null;
  }) {
    setSaving(true);
    setError(null);
    setSaveSuccess(null);
    try {
      const payload: Record<string, unknown> = {
        addonName: addonName.trim() || "Cinephind Lists",
        useRpdbPosters: useRpdb,
      };
      if (extraPatch && "mdblistApiKey" in extraPatch) {
        payload.mdblistApiKey = extraPatch.mdblistApiKey;
      } else if (mdblistKeyInput.trim()) {
        payload.mdblistApiKey = mdblistKeyInput.trim();
      }
      if (extraPatch && "rpdbApiKey" in extraPatch) {
        payload.rpdbApiKey = extraPatch.rpdbApiKey;
      } else if (rpdbKeyInput.trim()) {
        payload.rpdbApiKey = rpdbKeyInput.trim();
      }

      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save settings");
      onSettingsUpdated(data.settings as AppSettings);
      setAddonNameDraft(null);
      setUseRpdbDraft(null);
      setMdblistKeyInput("");
      setRpdbKeyInput("");
      setSaveSuccess("Settings updated. Manifest version bumped for Nuvio.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  }

  async function handleVerifyManifest() {
    if (!settings) return;
    setVerifying(true);
    setError(null);
    try {
      const res = await fetch(`/addon/${settings.addonToken}/manifest.json`, {
        cache: "no-store",
      });
      const data = (await res.json()) as StremioManifest;
      if (!res.ok) throw new Error("Manifest check returned an error");
      setVerifiedManifest(data);

      const counts: Record<string, number> = {};
      await Promise.all(
        (data.catalogs ?? []).map(async (cat) => {
          try {
            const cRes = await fetch(
              `/addon/${settings.addonToken}/catalog/${cat.type}/${cat.id}.json`,
              { cache: "no-store" }
            );
            if (cRes.ok) {
              const cData = (await cRes.json()) as { metas?: unknown[] };
              counts[cat.id] = cData.metas?.length ?? 0;
            }
          } catch {
            counts[cat.id] = 0;
          }
        })
      );
      setCatalogCounts(counts);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not reach addon manifest"
      );
    } finally {
      setVerifying(false);
    }
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h1 className="page-title">Nuvio &amp; Stremio Setup</h1>
          <p className="page-desc">
            Install your private Cinephind Addon on your device of choice (ex.
            Apple TV, Amazon FireTV, Android TV Box, Nvidia Shield, Smart-TV
            and many more). Every movie list you approve becomes a playable
            catalog row inside your Nuvio or Stremio Player.
          </p>
        </div>
      </div>

      {error ? <div className="notice-banner notice-error">{error}</div> : null}
      {saveSuccess ? (
        <div className="notice-banner notice-success">{saveSuccess}</div>
      ) : null}

      <div className="setup-grid">
        <div className="panel">
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <img
              src="/cinephind-logo.png"
              alt="Cinephind logo"
              className="setup-logo-badge"
            />
            <div>
              <h2 className="panel-title">Your Nuvio Addon URL</h2>
              <p className="panel-desc" style={{ marginTop: 3 }}>
                Paste this HTTPS link into Nuvio on your Nvidia Shield under{" "}
                <strong>Settings → Addons → Add Addon</strong>. Keep it private.
              </p>
            </div>
          </div>

          <div className="url-copy-box">
            <input
              type="text"
              readOnly
              value={manifestUrl || "Loading manifest URL…"}
              className="url-mono"
              aria-label="Nuvio Addon Manifest URL"
              onClick={(e) => (e.target as HTMLInputElement).select()}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleCopy}
              disabled={!manifestUrl}
            >
              {copied ? (
                <>
                  <Check size={14} /> Copied
                </>
              ) : (
                <>
                  <Copy size={14} /> Copy URL
                </>
              )}
            </button>
          </div>

          <div className="control-group">
            <label htmlFor="addon-name-input" className="control-label">
              Addon Display Name in Nuvio
            </label>
            <input
              id="addon-name-input"
              type="text"
              className="text-input"
              value={addonName}
              onChange={(e) => setAddonNameDraft(e.target.value)}
              placeholder="Cinephind Lists"
            />
          </div>

          <div className="switch-row">
            <div>
              <div style={{ fontSize: 14, fontWeight: 600 }}>
                RPDB Rating Posters
              </div>
              <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 2 }}>
                Serve posters with IMDb/RT score badges via your RatingPosterDB key
                (falls back cleanly to TMDB posters).
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={useRpdb}
              className={`switch-btn ${useRpdb ? "on" : ""}`}
              onClick={() => setUseRpdbDraft(!useRpdb)}
              aria-label="Toggle RPDB Rating Posters"
            />
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleSaveSettings()}
              disabled={saving || !settings}
            >
              {saving ? (
                <>
                  <Loader2 size={14} className="spin" /> Saving…
                </>
              ) : (
                <>
                  <Save size={14} /> Save Addon Settings
                </>
              )}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleVerifyManifest}
              disabled={verifying || !settings}
            >
              {verifying ? (
                <>
                  <Loader2 size={14} className="spin" /> Checking…
                </>
              ) : (
                <>
                  <RefreshCw size={14} /> Verify Manifest
                </>
              )}
            </button>
          </div>

          {verifiedManifest ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 13,
                  color: "#8ee0aa",
                  fontWeight: 600,
                }}
              >
                <CheckCircle2 size={16} />
                Manifest reachable · v{verifiedManifest.version} ·{" "}
                {verifiedManifest.catalogs.length} catalog
                {verifiedManifest.catalogs.length === 1 ? "" : "s"}
              </div>
              {verifiedManifest.catalogs.length === 0 ? (
                <p className="panel-desc">
                  No active lists yet. Curate and save a movie list to populate
                  catalogs inside Nuvio.
                </p>
              ) : (
                <div className="catalog-preview-list">
                  {verifiedManifest.catalogs.map((cat) => (
                    <div key={cat.id} className="catalog-preview-row">
                      <div>
                        <div style={{ fontWeight: 600 }}>{cat.name}</div>
                        <div className="catalog-preview-id">{cat.id}</div>
                      </div>
                      <span className="status-pill synced">
                        {catalogCounts[cat.id] ?? 0} movies
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>

        <div className="panel">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <ShieldCheck size={20} color="#e5a93b" />
            <h2 className="panel-title">Nvidia Shield Setup Guide</h2>
          </div>

          <ol className="steps-list">
            <li className="step-item">
              <span className="step-num">1</span>
              <span>
                Open <strong>Nuvio Player</strong> on your Nvidia Shield (tip:
                use the Nvidia Shield TV phone app to paste the URL quickly).
              </span>
            </li>
            <li className="step-item">
              <span className="step-num">2</span>
              <span>
                Navigate to <strong>Settings → Addons → Add Addon</strong>, paste
                your Cinephind manifest URL, and confirm installation.
              </span>
            </li>
            <li className="step-item">
              <span className="step-num">3</span>
              <span>
                Each active saved list appears as its own catalog row in Nuvio —
                with no redundant &ldquo;Latest&rdquo; duplicate. Editing movies
                in an existing list updates live automatically.
              </span>
            </li>
            <li className="step-item">
              <span className="step-num">4</span>
              <span>
                Whenever you create, rename, hide, or delete a list, tap{" "}
                <strong>Settings → Content &amp; Discovery → Addons → Refresh Addons</strong>{" "}
                inside Nuvio once to sync your catalog rows.
              </span>
            </li>
            <li className="step-item">
              <span className="step-num">5</span>
              <span>
                Prefer MDBList inside Nuvio&rsquo;s Library tab? Click{" "}
                <strong>Push to MDBList</strong> on any approved list to send the
                same movies to your MDBList Watchlist or a static MDBList list.
              </span>
            </li>
          </ol>

          <div className="notice-banner notice-info" style={{ marginBottom: 0 }}>
            <span style={{ fontSize: 12.5, lineHeight: 1.5 }}>
              Every movie served by Cinephind is verified with a real IMDb ID
              (<code style={{ fontFamily: "var(--font-mono)" }}>tt…</code>), so
              your existing Nuvio scrapers and metadata addons play every title
              seamlessly.
            </span>
          </div>
        </div>
      </div>

      <div className="panel" style={{ marginTop: 20 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div className="brand-mark" style={{ width: 42, height: 42 }}>
              <KeyRound size={19} />
            </div>
            <div>
              <h2 className="panel-title">AI Engine &amp; Encrypted Key Vault</h2>
              <p className="panel-desc" style={{ marginTop: 2 }}>
                {aiStatus?.configured
                  ? `Active: ${aiStatus.activeLabel ?? getPresetMeta(aiStatus.presetId, aiStatus.provider).label} (${aiStatus.model})${aiStatus.keyHint ? ` · Key ${aiStatus.keyHint}` : ""}${aiStatus.connections.length > 1 ? ` · ${aiStatus.connections.length} APIs saved` : ""} encrypted in Supabase.`
                  : "Connect Gemini, Claude, OpenAI, OpenRouter, Groq, DeepSeek, or any custom AI API."}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={onOpenAiVault}
          >
            <KeyRound size={15} />
            {aiStatus?.configured ? "Manage AI APIs" : "Connect AI API"}
          </button>
        </div>
      </div>

      <div className="panel" style={{ marginTop: 20 }}>
        <div>
          <h2 className="panel-title">Personal Integrations (Optional)</h2>
          <p className="panel-desc" style={{ marginTop: 3 }}>
            Save your own MDBList and RPDB keys for this account. Keys are
            AES-256 encrypted on the server and isolated to your account.
          </p>
        </div>

        <div className="review-title-grid">
          <div className="control-group">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <label htmlFor="personal-mdblist-key" className="control-label">
                MDBList API Key
              </label>
              {settings?.hasMdblistKey ? (
                <span style={{ fontSize: 11.5, color: "#8ee0aa" }}>
                  Saved ({settings.mdblistKeyHint})
                </span>
              ) : null}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                id="personal-mdblist-key"
                type="password"
                className="text-input"
                value={mdblistKeyInput}
                onChange={(e) => setMdblistKeyInput(e.target.value)}
                placeholder={
                  settings?.hasMdblistKey
                    ? "Enter new key to replace"
                    : "Paste your MDBList API key…"
                }
                autoComplete="off"
              />
              {settings?.hasMdblistKey && settings.mdblistKeyHint !== "server key" ? (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={saving}
                  onClick={() => handleSaveSettings({ mdblistApiKey: null })}
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>

          <div className="control-group">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <label htmlFor="personal-rpdb-key" className="control-label">
                RPDB API Key
              </label>
              {settings?.hasRpdbKey ? (
                <span style={{ fontSize: 11.5, color: "#8ee0aa" }}>
                  Saved ({settings.rpdbKeyHint})
                </span>
              ) : null}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                id="personal-rpdb-key"
                type="password"
                className="text-input"
                value={rpdbKeyInput}
                onChange={(e) => setRpdbKeyInput(e.target.value)}
                placeholder={
                  settings?.hasRpdbKey
                    ? "Enter new key to replace"
                    : "Paste your RatingPosterDB key…"
                }
                autoComplete="off"
              />
              {settings?.hasRpdbKey && settings.rpdbKeyHint !== "server key" ? (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={saving}
                  onClick={() => handleSaveSettings({ rpdbApiKey: null })}
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving || !settings || (!mdblistKeyInput.trim() && !rpdbKeyInput.trim())}
            onClick={() => handleSaveSettings()}
          >
            {saving ? (
              <>
                <Loader2 size={14} className="spin" /> Saving…
              </>
            ) : (
              <>
                <Save size={14} /> Save Integration Keys
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
