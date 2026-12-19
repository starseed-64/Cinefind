import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { generateText, type LanguageModel } from "ai";
import { decryptSecret, encryptSecret, makeSecretHint } from "./crypto-utils";
import { getSupabaseServerClient } from "./supabase";
import { getPresetMeta } from "./ai-providers";
import type {
  AiConnectionSummary,
  AiProviderId,
  AiVaultPublicStatus,
} from "./types";

interface RawAiConnectionRow {
  id: string;
  user_id: string | null;
  label: string;
  provider: AiProviderId;
  preset_id: string;
  model: string;
  base_url: string | null;
  encrypted_key: string;
  key_hint: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export function sanitizeAiError(rawMessage: string, explicitKey?: string): string {
  let msg = rawMessage;
  if (explicitKey && explicitKey.trim().length >= 6) {
    msg = msg.split(explicitKey.trim()).join("[REDACTED_KEY]");
  }
  return msg
    .replace(/AIza[A-Za-z0-9_-]{20,}/g, "[REDACTED_KEY]")
    .replace(/sk-[A-Za-z0-9_-]{16,}/g, "[REDACTED_KEY]")
    .replace(/gsk_[A-Za-z0-9_-]{16,}/g, "[REDACTED_KEY]")
    .replace(/xai-[A-Za-z0-9_-]{16,}/g, "[REDACTED_KEY]")
    .replace(/pplx-[A-Za-z0-9_-]{16,}/g, "[REDACTED_KEY]")
    .replace(/tgp_v1_[A-Za-z0-9_-]{12,}/g, "[REDACTED_KEY]")
    .replace(/fw_[A-Za-z0-9_-]{12,}/g, "[REDACTED_KEY]")
    .replace(/([?&](?:key|api_key|apikey)=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, "$1[REDACTED]")
    .slice(0, 280);
}

function normalizeBaseUrl(raw?: string | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Base URL must be a valid http:// or https:// URL.");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Base URL must start with https:// or http://.");
  }
  return trimmed.replace(/\/+$/, "");
}

function emptyAiStatus(): AiVaultPublicStatus {
  return {
    configured: false,
    unlocked: true,
    canUseAi: false,
    activeConnectionId: null,
    activeLabel: null,
    provider: null,
    presetId: null,
    model: null,
    baseUrl: null,
    keyHint: null,
    requirePinForAi: false,
    updatedAt: null,
    connections: [],
  };
}

async function getRawUserConnections(
  userId: string
): Promise<RawAiConnectionRow[]> {
  const sb = getSupabaseServerClient();
  const { data, error } = await sb
    .from("ai_connections")
    .select("*")
    .eq("user_id", userId)
    .order("is_active", { ascending: false })
    .order("updated_at", { ascending: false });

  if (error) {
    throw new Error(`Failed to read AI connections: ${error.message}`);
  }
  return (data as RawAiConnectionRow[]) ?? [];
}

function toConnectionSummary(row: RawAiConnectionRow): AiConnectionSummary {
  return {
    id: row.id,
    label: row.label,
    provider: row.provider,
    presetId: row.preset_id,
    model: row.model,
    baseUrl: row.base_url,
    keyHint: row.key_hint,
    isActive: row.is_active,
    updatedAt: row.updated_at,
  };
}

function buildPublicStatus(
  connections: RawAiConnectionRow[]
): AiVaultPublicStatus {
  if (connections.length === 0) {
    return emptyAiStatus();
  }

  const active = connections.find((c) => c.is_active) ?? connections[0];
  return {
    configured: true,
    unlocked: true,
    canUseAi: true,
    activeConnectionId: active.id,
    activeLabel: active.label,
    provider: active.provider,
    presetId: active.preset_id,
    model: active.model,
    baseUrl: active.base_url,
    keyHint: active.key_hint,
    requirePinForAi: false,
    updatedAt: active.updated_at,
    connections: connections.map(toConnectionSummary),
  };
}

export async function getPublicAiStatus(
  userId: string | null
): Promise<AiVaultPublicStatus> {
  if (!userId) return emptyAiStatus();
  const connections = await getRawUserConnections(userId);
  return buildPublicStatus(connections);
}

export function buildLanguageModel(
  provider: AiProviderId,
  modelId: string,
  apiKey: string,
  baseUrl?: string | null
): LanguageModel {
  const cleanBase = baseUrl?.trim() || undefined;
  switch (provider) {
    case "google": {
      const google = createGoogleGenerativeAI({
        apiKey,
        ...(cleanBase ? { baseURL: cleanBase } : {}),
      });
      return google(modelId);
    }
    case "openai": {
      const openai = createOpenAI({
        apiKey,
        ...(cleanBase ? { baseURL: cleanBase } : {}),
      });
      return openai(modelId);
    }
    case "anthropic": {
      const anthropic = createAnthropic({
        apiKey,
        ...(cleanBase ? { baseURL: cleanBase } : {}),
      });
      return anthropic(modelId);
    }
    case "openai-compatible": {
      const compat = createOpenAI({
        apiKey: apiKey || "ollama",
        baseURL: cleanBase,
      });
      return compat.chat(modelId);
    }
  }
}

export async function testProviderConnection(params: {
  provider: AiProviderId;
  model: string;
  apiKey: string;
  baseUrl?: string | null;
}): Promise<void> {
  const model = buildLanguageModel(
    params.provider,
    params.model,
    params.apiKey,
    params.baseUrl
  );
  try {
    await generateText({
      model,
      prompt: "Reply with the single word: OK",
      maxOutputTokens: 20,
    });
  } catch (err) {
    const msg = sanitizeAiError(
      err instanceof Error ? err.message : "Connection test failed",
      params.apiKey
    );
    throw new Error(`AI provider rejected the credentials or model: ${msg}`);
  }
}

export async function saveAiVaultConfig(
  userId: string,
  input: {
    connectionId?: string;
    label?: string;
    presetId?: string;
    provider: AiProviderId;
    model: string;
    baseUrl?: string | null;
    apiKey?: string;
    verifyConnection?: boolean;
  }
): Promise<{ status: AiVaultPublicStatus }> {
  const sb = getSupabaseServerClient();
  const existingConnections = await getRawUserConnections(userId);

  const presetMeta = getPresetMeta(input.presetId, input.provider);
  const cleanModel = input.model.trim();
  if (!cleanModel) {
    throw new Error("Enter or choose a model ID.");
  }

  const cleanBaseUrl = normalizeBaseUrl(
    input.baseUrl ?? presetMeta.defaultBaseUrl
  );
  if (input.provider === "openai-compatible" && !cleanBaseUrl) {
    throw new Error("Enter the Base URL for your OpenAI-compatible API.");
  }

  const targetExisting = input.connectionId
    ? existingConnections.find((c) => c.id === input.connectionId)
    : undefined;

  let plaintextKey: string;
  let encryptedKey: string;
  let keyHint: string;

  if (input.apiKey && input.apiKey.trim()) {
    plaintextKey = input.apiKey.trim();
    encryptedKey = encryptSecret(plaintextKey);
    keyHint = makeSecretHint(plaintextKey);
  } else if (targetExisting) {
    plaintextKey = decryptSecret(targetExisting.encrypted_key);
    encryptedKey = targetExisting.encrypted_key;
    keyHint = targetExisting.key_hint;
  } else if (presetMeta.keyOptional) {
    plaintextKey = "ollama";
    encryptedKey = encryptSecret(plaintextKey);
    keyHint = "local";
  } else {
    throw new Error("An AI API key is required.");
  }

  if (input.verifyConnection !== false) {
    await testProviderConnection({
      provider: input.provider,
      model: cleanModel,
      apiKey: plaintextKey,
      baseUrl: cleanBaseUrl,
    });
  }

  const cleanLabel =
    input.label?.trim() || targetExisting?.label || presetMeta.label;
  const nowIso = new Date().toISOString();

  if (existingConnections.length > 0) {
    await sb
      .from("ai_connections")
      .update({ is_active: false })
      .eq("user_id", userId)
      .neq("id", targetExisting?.id ?? "00000000-0000-0000-0000-000000000000");
  }

  if (targetExisting) {
    const { error } = await sb
      .from("ai_connections")
      .update({
        label: cleanLabel,
        provider: input.provider,
        preset_id: presetMeta.id,
        model: cleanModel,
        base_url: cleanBaseUrl,
        encrypted_key: encryptedKey,
        key_hint: keyHint,
        is_active: true,
        updated_at: nowIso,
      })
      .eq("id", targetExisting.id)
      .eq("user_id", userId);

    if (error) {
      throw new Error(`Failed to update AI connection: ${error.message}`);
    }
  } else {
    const { error } = await sb.from("ai_connections").insert({
      user_id: userId,
      label: cleanLabel,
      provider: input.provider,
      preset_id: presetMeta.id,
      model: cleanModel,
      base_url: cleanBaseUrl,
      encrypted_key: encryptedKey,
      key_hint: keyHint,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
    });

    if (error) {
      throw new Error(`Failed to save AI connection: ${error.message}`);
    }
  }

  const updatedConnections = await getRawUserConnections(userId);
  return { status: buildPublicStatus(updatedConnections) };
}

export async function activateAiConnection(
  userId: string,
  input: { connectionId?: string }
): Promise<{ status: AiVaultPublicStatus }> {
  const sb = getSupabaseServerClient();
  const connections = await getRawUserConnections(userId);

  if (connections.length === 0) {
    throw new Error("No AI connections saved yet.");
  }

  if (input.connectionId) {
    const target = connections.find((c) => c.id === input.connectionId);
    if (!target) {
      throw new Error("AI connection not found.");
    }
    const nowIso = new Date().toISOString();
    await sb
      .from("ai_connections")
      .update({ is_active: false })
      .eq("user_id", userId)
      .neq("id", target.id);
    const { error } = await sb
      .from("ai_connections")
      .update({ is_active: true, updated_at: nowIso })
      .eq("id", target.id)
      .eq("user_id", userId);
    if (error) {
      throw new Error(`Failed to switch AI connection: ${error.message}`);
    }
  }

  const updatedConnections = await getRawUserConnections(userId);
  return { status: buildPublicStatus(updatedConnections) };
}

export async function deleteAiVaultConfig(
  userId: string,
  opts?: { connectionId?: string }
): Promise<{ clearedAll: boolean; status: AiVaultPublicStatus }> {
  const sb = getSupabaseServerClient();

  if (opts?.connectionId) {
    const { error } = await sb
      .from("ai_connections")
      .delete()
      .eq("id", opts.connectionId)
      .eq("user_id", userId);
    if (error) {
      throw new Error(`Failed to remove AI connection: ${error.message}`);
    }

    const remaining = await getRawUserConnections(userId);
    if (remaining.length === 0) {
      return { clearedAll: true, status: emptyAiStatus() };
    }

    let active = remaining.find((c) => c.is_active);
    if (!active) {
      active = remaining[0];
      await sb
        .from("ai_connections")
        .update({ is_active: true })
        .eq("id", active.id)
        .eq("user_id", userId);
      active.is_active = true;
    }

    return { clearedAll: false, status: buildPublicStatus(remaining) };
  }

  const { error } = await sb
    .from("ai_connections")
    .delete()
    .eq("user_id", userId);
  if (error) {
    throw new Error(`Failed to remove AI keys: ${error.message}`);
  }
  return { clearedAll: true, status: emptyAiStatus() };
}

export type ResolvedAiHandle =
  | {
      state: "ready";
      model: LanguageModel;
      provider: AiProviderId;
      presetId: string;
      label: string;
      modelId: string;
      apiKey: string;
    }
  | {
      state: "unconfigured";
    };

export async function resolveConfiguredAiModel(
  userId: string | null
): Promise<ResolvedAiHandle> {
  if (!userId) {
    return { state: "unconfigured" };
  }

  const connections = await getRawUserConnections(userId);
  if (connections.length === 0) {
    return { state: "unconfigured" };
  }

  const active = connections.find((c) => c.is_active) ?? connections[0];
  const plaintextKey = decryptSecret(active.encrypted_key);
  const model = buildLanguageModel(
    active.provider,
    active.model,
    plaintextKey,
    active.base_url
  );

  return {
    state: "ready",
    model,
    provider: active.provider,
    presetId: active.preset_id,
    label: active.label,
    modelId: active.model,
    apiKey: plaintextKey,
  };
}
