"use client";

import { useState } from "react";
import {
  Check,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import { AI_PROVIDER_PRESETS, getPresetMeta } from "@/lib/ai-providers";
import type {
  AiConnectionSummary,
  AiPresetId,
  AiProviderId,
  AiVaultPublicStatus,
} from "@/lib/types";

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
  const connections = status?.connections ?? [];

  const initialPreset = getPresetMeta(status?.presetId, status?.provider);

  const [editingId, setEditingId] = useState<string | null>(
    isUnlocked && status?.activeConnectionId ? status.activeConnectionId : null
  );
  const [presetId, setPresetId] = useState<AiPresetId>(initialPreset.id);
  const [provider, setProvider] = useState<AiProviderId>(
    status?.provider ?? initialPreset.provider
  );
  const [label, setLabel] = useState<string>(
    status?.activeLabel ?? initialPreset.label
  );
  const [model, setModel] = useState<string>(
    status?.model ?? initialPreset.models[0]?.id ?? ""
  );
  const [useCustomModel, setUseCustomModel] = useState<boolean>(() => {
    if (!status?.model) return initialPreset.models.length === 0;
    return !initialPreset.models.some((m) => m.id === status.model);
  });
  const [baseUrl, setBaseUrl] = useState<string>(
    status?.baseUrl ?? initialPreset.defaultBaseUrl ?? ""
  );
  const [showCustomBaseUrl, setShowCustomBaseUrl] = useState<boolean>(
    Boolean(status?.baseUrl) || initialPreset.provider === "openai-compatible"
  );

  const [apiKey, setApiKey] = useState("");
  const [ownerPin, setOwnerPin] = useState("");
  const [unlockPin, setUnlockPin] = useState("");
  const [requirePinForAi, setRequirePinForAi] = useState<boolean>(
    status?.requirePinForAi ?? true
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const activePreset = getPresetMeta(presetId, provider);

  function loadPreset(nextPresetId: AiPresetId) {
    const meta = getPresetMeta(nextPresetId);
    setPresetId(meta.id);
    setProvider(meta.provider);
    setLabel(meta.label);
    const defaultModel = meta.models[0]?.id ?? "";
    setModel(defaultModel);
    setUseCustomModel(meta.models.length === 0);
    setBaseUrl(meta.defaultBaseUrl ?? "");
    setShowCustomBaseUrl(meta.provider === "openai-compatible");
    setError(null);
  }

  function startNewConnection() {
    setEditingId(null);
    setApiKey("");
    setSuccess(null);
    setError(null);
    loadPreset("google");
  }

  function startEditConnection(conn: AiConnectionSummary) {
    const meta = getPresetMeta(conn.presetId, conn.provider);
    setEditingId(conn.id);
    setPresetId(meta.id);
    setProvider(conn.provider);
    setLabel(conn.label);
    setModel(conn.model);
    setUseCustomModel(!meta.models.some((m) => m.id === conn.model));
    setBaseUrl(conn.baseUrl ?? meta.defaultBaseUrl ?? "");
    setShowCustomBaseUrl(
      Boolean(conn.baseUrl) || conn.provider === "openai-compatible"
    );
    setApiKey("");
    setError(null);
    setSuccess(null);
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
      const nextStatus = data.status as AiVaultPublicStatus;
      onStatusChanged(nextStatus);
      setUnlockPin("");
      setSuccess("AI vault unlocked for this browser.");
      const activeConn =
        nextStatus.connections.find((c) => c.isActive) ??
        nextStatus.connections[0];
      if (activeConn) {
        startEditConnection(activeConn);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unlock");
    } finally {
      setBusy(false);
    }
  }

  async function handleActivateConnection(connId: string) {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/ai/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connectionId: connId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not switch AI provider");
      const nextStatus = data.status as AiVaultPublicStatus;
      onStatusChanged(nextStatus);
      const switched = nextStatus.connections.find((c) => c.id === connId);
      if (switched) startEditConnection(switched);
      setSuccess(
        `Switched active AI to ${switched?.label ?? "selected connection"}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Switch failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleTogglePinRequirement() {
    const nextVal = !requirePinForAi;
    setRequirePinForAi(nextVal);
    if (isConfigured && isUnlocked) {
      try {
        const res = await fetch("/api/ai/config", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ requirePinForAi: nextVal }),
        });
        const data = await res.json();
        if (res.ok && data.status) {
          onStatusChanged(data.status as AiVaultPublicStatus);
        }
      } catch {
        // silent fallback; will also persist on Save
      }
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const editingExisting = Boolean(editingId);
    if (!editingExisting && !apiKey.trim() && !activePreset.keyOptional) {
      setError(`Paste your ${activePreset.label} API key to connect.`);
      return;
    }
    if (!isConfigured && ownerPin.trim().length < 4) {
      setError("Set an Owner PIN (at least 4 characters) to protect your keys.");
      return;
    }
    if (!model.trim()) {
      setError("Enter or choose a model ID.");
      return;
    }
    if (provider === "openai-compatible" && !baseUrl.trim()) {
      setError("Enter the Base URL for your OpenAI-compatible provider.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/ai/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          connectionId: editingId ?? undefined,
          presetId,
          label: label.trim() || activePreset.label,
          provider,
          model: model.trim(),
          baseUrl: showCustomBaseUrl || provider === "openai-compatible"
            ? baseUrl.trim() || null
            : null,
          apiKey: apiKey.trim() || undefined,
          ownerPin: ownerPin.trim() || undefined,
          requirePinForAi,
          verifyConnection: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save AI configuration");

      const nextStatus = data.status as AiVaultPublicStatus;
      onStatusChanged(nextStatus);
      setApiKey("");
      setOwnerPin("");
      if (nextStatus.activeConnectionId) {
        setEditingId(nextStatus.activeConnectionId);
      }
      setSuccess(
        `Verified & encrypted! ${nextStatus.activeLabel} (${nextStatus.model}) is active.`
      );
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

  async function handleDeleteConnection(conn?: AiConnectionSummary) {
    const promptMsg = conn
      ? `Remove "${conn.label}" (${conn.model}) from your AI Vault?`
      : "Remove ALL stored AI API keys from Cinephind?";
    if (!window.confirm(promptMsg)) return;

    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/ai/config", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(conn ? { connectionId: conn.id } : {}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not remove AI connection");
      const nextStatus = data.status as AiVaultPublicStatus;
      onStatusChanged(nextStatus);
      if (!nextStatus.configured) {
        setEditingId(null);
        setApiKey("");
        setOwnerPin("");
        setSuccess("All stored AI connections deleted.");
      } else {
        const activeConn =
          nextStatus.connections.find((c) => c.isActive) ??
          nextStatus.connections[0];
        if (activeConn) startEditConnection(activeConn);
        setSuccess(`Removed ${conn?.label ?? "connection"}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove key");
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
      <div className="modal-card ai-vault-modal">
        <div className="modal-header">
          <div>
            <h2 id="ai-vault-title" className="modal-title">
              AI Engine &amp; Key Vault
            </h2>
            <p className="panel-desc" style={{ marginTop: 4 }}>
              Connect Gemini, Claude, OpenAI, OpenRouter, Groq, DeepSeek, Grok,
              Ollama, or any custom AI API. Keys are AES-256 encrypted on the
              server and never exposed to browsers.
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

        <div className="modal-scroll-body">
          {error ? (
            <div className="notice-banner notice-error" style={{ marginBottom: 0 }}>
              {error}
            </div>
          ) : null}
          {success ? (
            <div
              className="notice-banner notice-success"
              style={{ marginBottom: 0 }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <CheckCircle2 size={16} />
                <span>{success}</span>
              </div>
            </div>
          ) : null}

          {isConfigured && !isUnlocked ? (
            <form
              id="vault-unlock-form"
              onSubmit={handleUnlock}
              style={{ display: "flex", flexDirection: "column", gap: 14 }}
            >
              <div className="notice-banner notice-info" style={{ marginBottom: 0 }}>
                <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                  <Lock
                    size={17}
                    color="#e5a93b"
                    style={{ flexShrink: 0, marginTop: 2 }}
                  />
                  <div style={{ fontSize: 13, lineHeight: 1.5 }}>
                    <strong>{status?.activeLabel ?? activePreset.label}</strong>{" "}
                    (<code style={{ fontFamily: "var(--font-mono)" }}>{status?.model}</code>)
                    is saved and protected. Enter your Owner PIN to manage your AI
                    connections
                    {status?.requirePinForAi ? " or run AI curation." : "."}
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
            </form>
          ) : (
            <form
              id="vault-save-form"
              onSubmit={handleSave}
              style={{ display: "flex", flexDirection: "column", gap: 14 }}
            >
              {isConfigured && isUnlocked && connections.length > 0 ? (
                <div className="saved-connections-box">
                  <div className="saved-connections-head">
                    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                      <ShieldCheck size={15} color="#53b876" />
                      <span className="control-label" style={{ margin: 0 }}>
                        Connected AI APIs ({connections.length})
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={startNewConnection}
                        disabled={busy}
                      >
                        <Plus size={12} /> Add AI API
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => handleLock(false)}
                        disabled={busy}
                        title="Lock vault for this browser"
                      >
                        <Lock size={12} /> Lock
                      </button>
                    </div>
                  </div>

                  <div className="saved-connections-list">
                    {connections.map((conn) => (
                      <div
                        key={conn.id}
                        className={`saved-conn-row ${conn.isActive ? "active" : ""}`}
                      >
                        <div className="saved-conn-info">
                          <div className="saved-conn-title">
                            <span>{conn.label}</span>
                            {conn.isActive ? (
                              <span className="conn-active-badge">
                                <Check size={10} /> Active
                              </span>
                            ) : null}
                          </div>
                          <div className="saved-conn-meta">
                            <code>{conn.model}</code> · {conn.keyHint}
                          </div>
                        </div>
                        <div className="saved-conn-actions">
                          {!conn.isActive ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleActivateConnection(conn.id)}
                              disabled={busy}
                            >
                              Use
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => startEditConnection(conn)}
                            disabled={busy}
                            aria-label={`Edit ${conn.label}`}
                            title="Edit connection"
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleDeleteConnection(conn)}
                            disabled={busy}
                            aria-label={`Delete ${conn.label}`}
                            title="Delete connection"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="control-group">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <span className="control-label">
                    {editingId ? "Editing Connection Provider" : "Choose Any AI Provider"}
                  </span>
                  <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    {activePreset.docsHint}
                  </span>
                </div>
                <div className="provider-grid-compact">
                  {AI_PROVIDER_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`provider-chip ${presetId === p.id ? "active" : ""}`}
                      onClick={() => loadPreset(p.id)}
                    >
                      {p.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              {presetId === "custom" ? (
                <div className="control-group">
                  <label htmlFor="custom-dialect" className="control-label">
                    API Protocol
                  </label>
                  <select
                    id="custom-dialect"
                    className="text-input"
                    value={provider}
                    onChange={(e) => setProvider(e.target.value as AiProviderId)}
                  >
                    <option value="openai-compatible">
                      OpenAI-Compatible (/v1/chat/completions)
                    </option>
                    <option value="anthropic">Anthropic Messages API</option>
                    <option value="google">Google Gemini API</option>
                    <option value="openai">OpenAI Responses API</option>
                  </select>
                </div>
              ) : null}

              <div className="review-title-grid">
                <div className="control-group">
                  <label htmlFor="ai-conn-label" className="control-label">
                    Connection Name
                  </label>
                  <input
                    id="ai-conn-label"
                    type="text"
                    className="text-input"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder={activePreset.label}
                  />
                </div>

                <div className="control-group">
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <label htmlFor="ai-model-field" className="control-label">
                      Model
                    </label>
                    {activePreset.models.length > 0 ? (
                      <button
                        type="button"
                        className="inline-link-btn"
                        onClick={() => {
                          const next = !useCustomModel;
                          setUseCustomModel(next);
                          if (!next && activePreset.models[0]) {
                            setModel(activePreset.models[0].id);
                          }
                        }}
                      >
                        {useCustomModel ? "Use preset list" : "Custom model ID"}
                      </button>
                    ) : null}
                  </div>
                  {useCustomModel || activePreset.models.length === 0 ? (
                    <input
                      id="ai-model-field"
                      type="text"
                      className="text-input"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder={
                        activePreset.models[0]?.id ?? "e.g. gpt-4.1-mini or llama-3.3-70b"
                      }
                    />
                  ) : (
                    <select
                      id="ai-model-field"
                      className="text-input"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                    >
                      {activePreset.models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {showCustomBaseUrl || provider === "openai-compatible" ? (
                <div className="control-group">
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <label htmlFor="compat-baseurl" className="control-label">
                      Endpoint Base URL
                    </label>
                    {provider !== "openai-compatible" ? (
                      <button
                        type="button"
                        className="inline-link-btn"
                        onClick={() => {
                          setShowCustomBaseUrl(false);
                          setBaseUrl("");
                        }}
                      >
                        Use official default
                      </button>
                    ) : null}
                  </div>
                  <input
                    id="compat-baseurl"
                    type="url"
                    className="text-input"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder={
                      activePreset.defaultBaseUrl || "https://api.example.com/v1"
                    }
                  />
                </div>
              ) : (
                <div style={{ marginTop: -6 }}>
                  <button
                    type="button"
                    className="inline-link-btn"
                    onClick={() => setShowCustomBaseUrl(true)}
                  >
                    + Custom proxy / base URL (optional)
                  </button>
                </div>
              )}

              <div className="review-title-grid">
                <div className="control-group">
                  <label htmlFor="ai-api-key" className="control-label">
                    {editingId
                      ? "Replace API Key (optional)"
                      : `${activePreset.shortLabel} API Key${activePreset.keyOptional ? " (optional)" : ""}`}
                  </label>
                  <input
                    id="ai-api-key"
                    type="password"
                    className="text-input"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={
                      editingId
                        ? "Leave blank to keep saved key"
                        : activePreset.keyPlaceholder
                    }
                    autoComplete="off"
                  />
                </div>

                <div className="control-group">
                  <label htmlFor="ai-owner-pin" className="control-label">
                    {isConfigured ? "Change Owner PIN (optional)" : "Set Owner PIN (min 4 chars)"}
                  </label>
                  <input
                    id="ai-owner-pin"
                    type="password"
                    className="text-input"
                    value={ownerPin}
                    onChange={(e) => setOwnerPin(e.target.value)}
                    placeholder={
                      isConfigured ? "Keep current PIN" : "Protects all saved keys"
                    }
                    autoComplete="new-password"
                  />
                </div>
              </div>

              <div className="switch-row">
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>
                    Require Owner PIN to use AI curation
                  </div>
                  <div
                    style={{
                      fontSize: 11.5,
                      color: "var(--text-secondary)",
                      marginTop: 2,
                    }}
                  >
                    Visitors without your PIN cannot spend your quota or view any
                    connected APIs.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={requirePinForAi}
                  className={`switch-btn ${requirePinForAi ? "on" : ""}`}
                  onClick={handleTogglePinRequirement}
                  aria-label="Toggle Owner PIN requirement for AI usage"
                />
              </div>
            </form>
          )}
        </div>

        <div className="modal-footer">
          {isConfigured && !isUnlocked ? (
            <>
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Close
              </button>
              <button
                type="submit"
                form="vault-unlock-form"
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
            </>
          ) : (
            <>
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
              <button
                type="submit"
                form="vault-save-form"
                className="btn btn-primary"
                disabled={busy}
              >
                {busy ? (
                  <>
                    <Loader2 size={14} className="spin" /> Testing &amp; Saving…
                  </>
                ) : (
                  <>
                    <KeyRound size={14} />{" "}
                    {editingId ? "Verify & Update Connection" : "Verify & Connect API"}
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
