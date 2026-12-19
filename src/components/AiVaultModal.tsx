"use client";

import { useState } from "react";
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import type { AiProviderId, AiVaultPublicStatus } from "@/lib/types";

export const PROVIDER_CATALOG: Record<
  AiProviderId,
  {
    label: string;
    keyPlaceholder: string;
    models: Array<{ id: string; label: string }>;
  }
> = {
  google: {
    label: "Google Gemini",
    keyPlaceholder: "AIza...",
    models: [
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash (Recommended)" },
      { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro (Deepest)" },
      { id: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite (Fastest)" },
    ],
  },
  openai: {
    label: "OpenAI",
    keyPlaceholder: "sk-...",
    models: [
      { id: "gpt-4o-mini", label: "GPT-4o mini (Recommended)" },
      { id: "gpt-4o", label: "GPT-4o" },
      { id: "gpt-4.1-mini", label: "GPT-4.1 mini" },
      { id: "gpt-4.1", label: "GPT-4.1" },
    ],
  },
  anthropic: {
    label: "Anthropic Claude",
    keyPlaceholder: "sk-ant-...",
    models: [
      { id: "claude-sonnet-4-5", label: "Claude Sonnet 4.5 (Recommended)" },
      { id: "claude-haiku-4-5", label: "Claude Haiku 4.5 (Fast)" },
    ],
  },
  "openai-compatible": {
    label: "OpenAI-Compatible",
    keyPlaceholder: "sk-or-...",
    models: [{ id: "custom", label: "Custom Model ID" }],
  },
};

interface AiVaultModalProps {
  status: AiVaultPublicStatus | null;
  onStatusChanged: (next: AiVaultPublicStatus) => void;
  onClose: () => void;
}

export function AiVaultModal({
  status,
  onStatusChanged,
  onClose,
}: AiVaultModalProps) {
  const isConfigured = Boolean(status?.configured);
  const isUnlocked = Boolean(status?.unlocked);

  const [provider, setProvider] = useState<AiProviderId>(
    status?.provider ?? "google"
  );
  const [model, setModel] = useState<string>(
    status?.model ?? PROVIDER_CATALOG[status?.provider ?? "google"].models[0].id
  );
  const [baseUrl, setBaseUrl] = useState<string>(status?.baseUrl ?? "");
  const [apiKey, setApiKey] = useState("");
  const [ownerPin, setOwnerPin] = useState("");
  const [unlockPin, setUnlockPin] = useState("");
  const [requirePinForAi, setRequirePinForAi] = useState<boolean>(
    status?.requirePinForAi ?? true
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function handleSelectProvider(nextProvider: AiProviderId) {
    setProvider(nextProvider);
    setError(null);
    if (nextProvider === "openai-compatible") {
      setModel("");
    } else {
      setModel(PROVIDER_CATALOG[nextProvider].models[0].id);
    }
  }

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    if (!unlockPin.trim()) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/ai/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: unlockPin.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Invalid PIN");
      onStatusChanged(data.status as AiVaultPublicStatus);
      setUnlockPin("");
      setSuccess("AI vault unlocked for this browser.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unlock");
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!isConfigured && !apiKey.trim()) {
      setError("Paste your AI API key to connect.");
      return;
    }
    if (!isConfigured && ownerPin.trim().length < 4) {
      setError("Set an Owner PIN (at least 4 characters) to protect your key.");
      return;
    }
    if (!model.trim()) {
      setError("Enter or choose a model ID.");
      return;
    }
    if (provider === "openai-compatible" && !baseUrl.trim()) {
      setError("Enter the base URL for your OpenAI-compatible provider.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/ai/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          model: model.trim(),
          baseUrl: provider === "openai-compatible" ? baseUrl.trim() : null,
          apiKey: apiKey.trim() || undefined,
          ownerPin: ownerPin.trim() || undefined,
          requirePinForAi,
          verifyConnection: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save AI configuration");

      onStatusChanged(data.status as AiVaultPublicStatus);
      setApiKey("");
      setOwnerPin("");
      setSuccess("Verified & encrypted! Your AI API key is ready.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to verify key");
    } finally {
      setBusy(false);
    }
  }

  async function handleLock(revokeAll = false) {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/ai/lock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revokeAll }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not lock vault");
      onStatusChanged(data.status as AiVaultPublicStatus);
      setSuccess(
        revokeAll
          ? "Locked on all browsers and devices."
          : "Locked for this browser session."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to lock vault");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    const ok = window.confirm(
      "Remove your stored AI API key from Cinephind? You can reconnect a key anytime."
    );
    if (!ok) return;

    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/ai/config", { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not remove key");
      onStatusChanged(data.status as AiVaultPublicStatus);
      setApiKey("");
      setOwnerPin("");
      setSuccess("Stored AI API key deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete key");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-vault-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card" style={{ maxWidth: 580 }}>
        <div className="modal-header">
          <div>
            <h2 id="ai-vault-title" className="modal-title">
              AI Engine &amp; Key Vault
            </h2>
            <p className="panel-desc" style={{ marginTop: 4 }}>
              Connect Gemini, OpenAI, or Claude for interactive guided movie
              discovery. Keys are AES-256 encrypted on the server and never sent to
              browsers.
            </p>
          </div>
          <button
            type="button"
            className="search-clear-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {error ? (
          <div className="notice-banner notice-error" style={{ marginBottom: 0 }}>
            {error}
          </div>
        ) : null}
        {success ? (
          <div className="notice-banner notice-success" style={{ marginBottom: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <CheckCircle2 size={16} />
              <span>{success}</span>
            </div>
          </div>
        ) : null}

        {isConfigured && !isUnlocked ? (
          <form
            onSubmit={handleUnlock}
            style={{ display: "flex", flexDirection: "column", gap: 16 }}
          >
            <div className="notice-banner notice-info" style={{ marginBottom: 0 }}>
              <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                <Lock size={17} color="#e5a93b" style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ fontSize: 13, lineHeight: 1.5 }}>
                  <strong>
                    {PROVIDER_CATALOG[status?.provider ?? "google"].label}
                  </strong>{" "}
                  (<code style={{ fontFamily: "var(--font-mono)" }}>{status?.model}</code>)
                  is saved and protected. Enter your Owner PIN to manage the key
                  {status?.requirePinForAi
                    ? " or run AI curation."
                    : "."}
                </div>
              </div>
            </div>

            <div className="control-group">
              <label htmlFor="vault-unlock-pin" className="control-label">
                Owner PIN
              </label>
              <input
                id="vault-unlock-pin"
                type="password"
                className="text-input"
                value={unlockPin}
                onChange={(e) => setUnlockPin(e.target.value)}
                placeholder="Enter your Owner PIN…"
                autoFocus
              />
            </div>

            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Close
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={busy || !unlockPin.trim()}
              >
                {busy ? (
                  <>
                    <Loader2 size={14} className="spin" /> Unlocking…
                  </>
                ) : (
                  <>
                    <Unlock size={14} /> Unlock AI Vault
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          <form
            onSubmit={handleSave}
            style={{ display: "flex", flexDirection: "column", gap: 16 }}
          >
            {isConfigured && isUnlocked ? (
              <div className="notice-banner notice-success" style={{ marginBottom: 0 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    width: "100%",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                    <ShieldCheck size={16} />
                    <span>
                      Active:{" "}
                      <strong>
                        {PROVIDER_CATALOG[status?.provider ?? "google"].label}
                      </strong>{" "}
                      ({status?.keyHint})
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleLock(false)}
                      disabled={busy}
                    >
                      <Lock size={12} /> Lock
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={handleDelete}
                      disabled={busy}
                      aria-label="Delete stored API key"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="control-group">
              <span className="control-label">AI Provider</span>
              <div className="provider-grid">
                {(Object.keys(PROVIDER_CATALOG) as AiProviderId[]).map((pid) => (
                  <button
                    key={pid}
                    type="button"
                    className={`provider-chip ${provider === pid ? "active" : ""}`}
                    onClick={() => handleSelectProvider(pid)}
                  >
                    {PROVIDER_CATALOG[pid].label}
                  </button>
                ))}
              </div>
            </div>

            {provider === "openai-compatible" ? (
              <>
                <div className="control-group">
                  <label htmlFor="compat-baseurl" className="control-label">
                    Base URL
                  </label>
                  <input
                    id="compat-baseurl"
                    type="url"
                    className="text-input"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder="https://openrouter.ai/api/v1"
                  />
                </div>
                <div className="control-group">
                  <label htmlFor="compat-model" className="control-label">
                    Model ID
                  </label>
                  <input
                    id="compat-model"
                    type="text"
                    className="text-input"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="google/gemini-2.5-flash"
                  />
                </div>
              </>
            ) : (
              <div className="control-group">
                <label htmlFor="ai-model-select" className="control-label">
                  Model
                </label>
                <select
                  id="ai-model-select"
                  className="text-input"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                >
                  {PROVIDER_CATALOG[provider].models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="control-group">
              <label htmlFor="ai-api-key" className="control-label">
                {isConfigured
                  ? "Replace API Key (leave blank to keep saved key)"
                  : `${PROVIDER_CATALOG[provider].label} API Key`}
              </label>
              <input
                id="ai-api-key"
                type="password"
                className="text-input"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={
                  isConfigured
                    ? `Saved (${status?.keyHint}) — paste new key to replace`
                    : PROVIDER_CATALOG[provider].keyPlaceholder
                }
                autoComplete="off"
              />
            </div>

            <div className="control-group">
              <label htmlFor="ai-owner-pin" className="control-label">
                {isConfigured
                  ? "Change Owner PIN (leave blank to keep current PIN)"
                  : "Set Owner PIN (min 4 characters)"}
              </label>
              <input
                id="ai-owner-pin"
                type="password"
                className="text-input"
                value={ownerPin}
                onChange={(e) => setOwnerPin(e.target.value)}
                placeholder={
                  isConfigured
                    ? "Optional new PIN…"
                    : "Protects your key from other visitors"
                }
                autoComplete="new-password"
              />
            </div>

            <div className="switch-row">
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                  Require Owner PIN to use AI curation
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: "var(--text-secondary)",
                    marginTop: 2,
                  }}
                >
                  Recommended: visitors without your PIN cannot spend your API
                  quota or view any key info.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={requirePinForAi}
                className={`switch-btn ${requirePinForAi ? "on" : ""}`}
                onClick={() => setRequirePinForAi((v) => !v)}
                aria-label="Toggle Owner PIN requirement for AI usage"
              />
            </div>

            <div className="modal-footer">
              {isConfigured && isUnlocked ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ marginRight: "auto" }}
                  onClick={() => handleLock(true)}
                  disabled={busy}
                >
                  Lock All Devices
                </button>
              ) : null}
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Close
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? (
                  <>
                    <Loader2 size={14} className="spin" /> Testing &amp; Saving…
                  </>
                ) : (
                  <>
                    <KeyRound size={14} />{" "}
                    {isConfigured ? "Update Encrypted Vault" : "Verify & Save Key"}
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
