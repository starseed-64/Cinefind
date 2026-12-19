import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { generateText, type LanguageModel } from "ai";
import { getSupabaseServerClient } from "./supabase";
import { getPresetMeta } from "./ai-providers";
import type {
  AiConnectionSummary,
  AiProviderId,
  AiVaultPublicStatus,
} from "./types";

const OWNER_COOKIE_NAME = "cinephind_owner";
const OWNER_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

interface RawAiVaultRow {
  id: number;
  provider: AiProviderId;
  model: string;
  base_url: string | null;
  encrypted_key: string;
  key_hint: string;
  owner_pin_hash: string;
  require_pin_for_ai: boolean;
  session_version: number;
  created_at: string;
  updated_at: string;
}

interface RawAiConnectionRow {
  id: string;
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

function getMasterSecret(): string {
  const secret = process.env.APP_DB_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("Server encryption secret is not configured");
  }
  return secret;
}

function getAesKey(): Buffer {
  return crypto
    .createHash("sha256")
    .update(`cinephind-ai-vault-v1:${getMasterSecret()}`)
    .digest();
}

export function encryptApiKey(plaintext: string): string {
  const key = getAesKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext.trim(), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptApiKey(payload: string): string {
  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Invalid encrypted credential payload");
  }
  const iv = Buffer.from(parts[1], "base64");
  const tag = Buffer.from(parts[2], "base64");
  const data = Buffer.from(parts[3], "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", getAesKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(pin, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPin(pin: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const expectedBuf = Buffer.from(expectedHex, "hex");
  const actualBuf = crypto.scryptSync(pin, salt, 64);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function makeKeyHint(apiKey: string): string {
  const clean = apiKey.trim();
  if (clean.length < 8) return "••••";
  return `••••${clean.slice(-4)}`;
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

function signCookieToken(sessionVersion: number): string {
  const expiresAt = Date.now() + OWNER_COOKIE_MAX_AGE * 1000;
  const payload = `v1.${sessionVersion}.${expiresAt}`;
  const sig = crypto
    .createHmac("sha256", `cinephind-cookie:${getMasterSecret()}`)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function verifyCookieToken(token: string | undefined, expectedVersion: number): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") return false;
  const [verPrefix, verStr, expStr, sig] = parts;
  const sessionVersion = Number(verStr);
  const expiresAt = Number(expStr);
  if (!Number.isFinite(sessionVersion) || sessionVersion !== expectedVersion) {
    return false;
  }
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) {
    return false;
  }
  const payload = `${verPrefix}.${verStr}.${expStr}`;
  const expectedSig = crypto
    .createHmac("sha256", `cinephind-cookie:${getMasterSecret()}`)
    .update(payload)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export function attachOwnerCookie(
  res: NextResponse,
  sessionVersion: number
): void {
  const token = signCookieToken(sessionVersion);
  res.cookies.set(OWNER_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: OWNER_COOKIE_MAX_AGE,
  });
}

export function clearOwnerCookie(res: NextResponse): void {
  res.cookies.set(OWNER_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

async function getRawAiVaultRow(): Promise<RawAiVaultRow | null> {
  const sb = getSupabaseServerClient();
  const { data, error } = await sb
    .from("ai_vault")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to read AI vault: ${error.message}`);
  }
  return (data as RawAiVaultRow | null) ?? null;
}

async function getRawAiConnections(): Promise<RawAiConnectionRow[]> {
  const sb = getSupabaseServerClient();
  const { data, error } = await sb
    .from("ai_connections")
    .select("*")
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

export async function isOwnerUnlockedForRow(
  row: RawAiVaultRow | null
): Promise<boolean> {
  if (!row) return false;
  const cookieStore = await cookies();
  const cookieVal = cookieStore.get(OWNER_COOKIE_NAME)?.value;
  return verifyCookieToken(cookieVal, row.session_version);
}

function buildPublicStatus(
  vaultRow: RawAiVaultRow | null,
  connections: RawAiConnectionRow[],
  unlocked: boolean
): AiVaultPublicStatus {
  if (!vaultRow || connections.length === 0) {
    return {
      configured: false,
      unlocked: false,
      canUseAi: false,
      activeConnectionId: null,
      activeLabel: null,
      provider: null,
      presetId: null,
      model: null,
      baseUrl: null,
      keyHint: null,
      requirePinForAi: vaultRow?.require_pin_for_ai ?? true,
      updatedAt: null,
      connections: [],
    };
  }

  const active = connections.find((c) => c.is_active) ?? connections[0];
  const canUseAi = unlocked || !vaultRow.require_pin_for_ai;

  return {
    configured: true,
    unlocked,
    canUseAi,
    activeConnectionId: unlocked ? active.id : null,
    activeLabel: active.label,
    provider: active.provider,
    presetId: active.preset_id,
    model: active.model,
    baseUrl: unlocked ? active.base_url : null,
    keyHint: unlocked ? active.key_hint : null,
    requirePinForAi: vaultRow.require_pin_for_ai,
    updatedAt: unlocked ? active.updated_at : null,
    connections: unlocked ? connections.map(toConnectionSummary) : [],
  };
}

export async function getPublicAiStatus(): Promise<AiVaultPublicStatus> {
  const [vaultRow, connections] = await Promise.all([
    getRawAiVaultRow(),
    getRawAiConnections(),
  ]);
  const unlocked = await isOwnerUnlockedForRow(vaultRow);
  return buildPublicStatus(vaultRow, connections, unlocked);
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

async function syncVaultMirrorFromActive(
  vaultRow: RawAiVaultRow,
  active: RawAiConnectionRow
): Promise<void> {
  const sb = getSupabaseServerClient();
  await sb
    .from("ai_vault")
    .update({
      provider: active.provider,
      model: active.model,
      base_url: active.base_url,
      encrypted_key: active.encrypted_key,
      key_hint: active.key_hint,
      updated_at: new Date().toISOString(),
    })
    .eq("id", vaultRow.id);
}

export async function saveAiVaultConfig(input: {
  connectionId?: string;
  label?: string;
  presetId?: string;
  provider: AiProviderId;
  model: string;
  baseUrl?: string | null;
  apiKey?: string;
  ownerPin?: string;
  currentPin?: string;
  requirePinForAi?: boolean;
  verifyConnection?: boolean;
}): Promise<{ status: AiVaultPublicStatus; sessionVersion: number }> {
  const sb = getSupabaseServerClient();
  const [existingVault, existingConnections] = await Promise.all([
    getRawAiVaultRow(),
    getRawAiConnections(),
  ]);
  const alreadyUnlocked = await isOwnerUnlockedForRow(existingVault);

  if (existingVault) {
    const pinOk =
      Boolean(input.currentPin) &&
      verifyPin(input.currentPin!, existingVault.owner_pin_hash);
    if (!alreadyUnlocked && !pinOk) {
      throw new Error("OWNER_AUTH_REQUIRED");
    }
  }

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
    encryptedKey = encryptApiKey(plaintextKey);
    keyHint = makeKeyHint(plaintextKey);
  } else if (targetExisting) {
    plaintextKey = decryptApiKey(targetExisting.encrypted_key);
    encryptedKey = targetExisting.encrypted_key;
    keyHint = targetExisting.key_hint;
  } else if (presetMeta.keyOptional) {
    plaintextKey = "ollama";
    encryptedKey = encryptApiKey(plaintextKey);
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

  let ownerPinHash: string;
  let sessionVersion = existingVault?.session_version ?? 1;

  if (input.ownerPin && input.ownerPin.trim()) {
    if (input.ownerPin.trim().length < 4) {
      throw new Error("Owner PIN must be at least 4 characters.");
    }
    ownerPinHash = hashPin(input.ownerPin.trim());
    if (existingVault) {
      sessionVersion = existingVault.session_version + 1;
    }
  } else if (existingVault) {
    ownerPinHash = existingVault.owner_pin_hash;
  } else {
    throw new Error(
      "Please set an Owner PIN (at least 4 characters) to protect your API keys."
    );
  }

  const requirePinForAi =
    typeof input.requirePinForAi === "boolean"
      ? input.requirePinForAi
      : (existingVault?.require_pin_for_ai ?? true);

  const cleanLabel =
    input.label?.trim() || targetExisting?.label || presetMeta.label;
  const nowIso = new Date().toISOString();

  // Deactivate previous active connections so the newly saved/edited connection becomes active
  if (existingConnections.length > 0) {
    await sb
      .from("ai_connections")
      .update({ is_active: false })
      .neq("id", targetExisting?.id ?? "00000000-0000-0000-0000-000000000000");
  }

  let savedConnection: RawAiConnectionRow;

  if (targetExisting) {
    const { data, error } = await sb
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
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(`Failed to update AI connection: ${error?.message ?? "unknown"}`);
    }
    savedConnection = data as RawAiConnectionRow;
  } else {
    const { data, error } = await sb
      .from("ai_connections")
      .insert({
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
      })
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(`Failed to save AI connection: ${error?.message ?? "unknown"}`);
    }
    savedConnection = data as RawAiConnectionRow;
  }

  const { error: vaultErr } = await sb.from("ai_vault").upsert(
    {
      id: 1,
      provider: savedConnection.provider,
      model: savedConnection.model,
      base_url: savedConnection.base_url,
      encrypted_key: savedConnection.encrypted_key,
      key_hint: savedConnection.key_hint,
      owner_pin_hash: ownerPinHash,
      require_pin_for_ai: requirePinForAi,
      session_version: sessionVersion,
      updated_at: nowIso,
    },
    { onConflict: "id" }
  );

  if (vaultErr) {
    throw new Error(`Failed to save AI vault state: ${vaultErr.message}`);
  }

  const updatedVault = await getRawAiVaultRow();
  const updatedConnections = await getRawAiConnections();

  return {
    sessionVersion,
    status: buildPublicStatus(updatedVault, updatedConnections, true),
  };
}

export async function activateAiConnection(input: {
  connectionId?: string;
  requirePinForAi?: boolean;
  ownerPin?: string;
  currentPin?: string;
}): Promise<{ status: AiVaultPublicStatus; sessionVersion: number }> {
  const sb = getSupabaseServerClient();
  const [vaultRow, connections] = await Promise.all([
    getRawAiVaultRow(),
    getRawAiConnections(),
  ]);

  if (!vaultRow || connections.length === 0) {
    throw new Error("No AI connections saved yet.");
  }

  const unlocked = await isOwnerUnlockedForRow(vaultRow);
  const pinOk =
    Boolean(input.currentPin) &&
    verifyPin(input.currentPin!, vaultRow.owner_pin_hash);
  if (!unlocked && !pinOk) {
    throw new Error("OWNER_AUTH_REQUIRED");
  }

  const nowIso = new Date().toISOString();
  let active = connections.find((c) => c.is_active) ?? connections[0];

  if (input.connectionId) {
    const target = connections.find((c) => c.id === input.connectionId);
    if (!target) {
      throw new Error("AI connection not found.");
    }
    await sb
      .from("ai_connections")
      .update({ is_active: false })
      .neq("id", target.id);
    const { data, error } = await sb
      .from("ai_connections")
      .update({ is_active: true, updated_at: nowIso })
      .eq("id", target.id)
      .select("*")
      .single();
    if (error || !data) {
      throw new Error(`Failed to switch AI connection: ${error?.message ?? "unknown"}`);
    }
    active = data as RawAiConnectionRow;
  }

  let sessionVersion = vaultRow.session_version;
  let ownerPinHash = vaultRow.owner_pin_hash;
  if (input.ownerPin && input.ownerPin.trim()) {
    if (input.ownerPin.trim().length < 4) {
      throw new Error("Owner PIN must be at least 4 characters.");
    }
    ownerPinHash = hashPin(input.ownerPin.trim());
    sessionVersion = vaultRow.session_version + 1;
  }

  const requirePinForAi =
    typeof input.requirePinForAi === "boolean"
      ? input.requirePinForAi
      : vaultRow.require_pin_for_ai;

  await sb
    .from("ai_vault")
    .update({
      provider: active.provider,
      model: active.model,
      base_url: active.base_url,
      encrypted_key: active.encrypted_key,
      key_hint: active.key_hint,
      owner_pin_hash: ownerPinHash,
      require_pin_for_ai: requirePinForAi,
      session_version: sessionVersion,
      updated_at: nowIso,
    })
    .eq("id", 1);

  const [updatedVault, updatedConnections] = await Promise.all([
    getRawAiVaultRow(),
    getRawAiConnections(),
  ]);

  return {
    sessionVersion,
    status: buildPublicStatus(updatedVault, updatedConnections, true),
  };
}

export async function verifyAndUnlockVault(
  pin: string
): Promise<{ ok: boolean; status: AiVaultPublicStatus; sessionVersion?: number }> {
  const [vaultRow, connections] = await Promise.all([
    getRawAiVaultRow(),
    getRawAiConnections(),
  ]);
  if (!vaultRow || connections.length === 0) {
    return {
      ok: false,
      status: buildPublicStatus(vaultRow, connections, false),
    };
  }
  const match = verifyPin(pin.trim(), vaultRow.owner_pin_hash);
  if (!match) {
    return {
      ok: false,
      status: buildPublicStatus(vaultRow, connections, false),
    };
  }

  return {
    ok: true,
    sessionVersion: vaultRow.session_version,
    status: buildPublicStatus(vaultRow, connections, true),
  };
}

export async function revokeVaultSessions(): Promise<void> {
  const row = await getRawAiVaultRow();
  if (!row) return;
  const unlocked = await isOwnerUnlockedForRow(row);
  if (!unlocked) throw new Error("OWNER_AUTH_REQUIRED");

  const sb = getSupabaseServerClient();
  await sb
    .from("ai_vault")
    .update({
      session_version: row.session_version + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);
}

export async function deleteAiVaultConfig(opts?: {
  connectionId?: string;
  pin?: string;
}): Promise<{ clearedAll: boolean; status: AiVaultPublicStatus }> {
  const sb = getSupabaseServerClient();
  const vaultRow = await getRawAiVaultRow();

  if (!vaultRow) {
    return {
      clearedAll: true,
      status: buildPublicStatus(null, [], false),
    };
  }

  const unlocked = await isOwnerUnlockedForRow(vaultRow);
  const pinOk =
    Boolean(opts?.pin) && verifyPin(opts!.pin!.trim(), vaultRow.owner_pin_hash);
  if (!unlocked && !pinOk) {
    throw new Error("OWNER_AUTH_REQUIRED");
  }

  if (opts?.connectionId) {
    const { error } = await sb
      .from("ai_connections")
      .delete()
      .eq("id", opts.connectionId);
    if (error) {
      throw new Error(`Failed to remove AI connection: ${error.message}`);
    }

    const remaining = await getRawAiConnections();
    if (remaining.length === 0) {
      await sb.from("ai_vault").delete().eq("id", 1);
      return {
        clearedAll: true,
        status: buildPublicStatus(null, [], false),
      };
    }

    let active = remaining.find((c) => c.is_active);
    if (!active) {
      active = remaining[0];
      await sb
        .from("ai_connections")
        .update({ is_active: true })
        .eq("id", active.id);
      active.is_active = true;
    }

    await syncVaultMirrorFromActive(vaultRow, active);
    const [updatedVault, updatedConnections] = await Promise.all([
      getRawAiVaultRow(),
      getRawAiConnections(),
    ]);
    return {
      clearedAll: false,
      status: buildPublicStatus(updatedVault, updatedConnections, true),
    };
  }

  // Delete all connections and vault lock
  await sb
    .from("ai_connections")
    .delete()
    .neq("id", "00000000-0000-0000-0000-000000000000");
  const { error } = await sb.from("ai_vault").delete().eq("id", 1);
  if (error) {
    throw new Error(`Failed to remove AI key: ${error.message}`);
  }
  return {
    clearedAll: true,
    status: buildPublicStatus(null, [], false),
  };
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
      state: "locked";
      provider: AiProviderId;
      presetId: string;
      label: string;
      modelId: string;
    }
  | {
      state: "unconfigured";
    };

export async function resolveConfiguredAiModel(): Promise<ResolvedAiHandle> {
  const [vaultRow, connections] = await Promise.all([
    getRawAiVaultRow(),
    getRawAiConnections(),
  ]);

  if (!vaultRow || connections.length === 0) {
    return { state: "unconfigured" };
  }

  const active = connections.find((c) => c.is_active) ?? connections[0];
  const unlocked = await isOwnerUnlockedForRow(vaultRow);

  if (vaultRow.require_pin_for_ai && !unlocked) {
    return {
      state: "locked",
      provider: active.provider,
      presetId: active.preset_id,
      label: active.label,
      modelId: active.model,
    };
  }

  const plaintextKey = decryptApiKey(active.encrypted_key);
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
