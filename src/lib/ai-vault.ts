import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { generateText, type LanguageModel } from "ai";
import { getSupabaseServerClient } from "./supabase";
import type { AiProviderId, AiVaultPublicStatus } from "./types";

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

export function sanitizeAiError(rawMessage: string): string {
  return rawMessage
    .replace(/AIza[A-Za-z0-9_-]{20,}/g, "[REDACTED_KEY]")
    .replace(/sk-[A-Za-z0-9_-]{16,}/g, "[REDACTED_KEY]")
    .replace(/([?&](?:key|api_key|apikey)=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, "$1[REDACTED]")
    .slice(0, 260);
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

export async function isOwnerUnlockedForRow(
  row: RawAiVaultRow | null
): Promise<boolean> {
  if (!row) return false;
  const cookieStore = await cookies();
  const cookieVal = cookieStore.get(OWNER_COOKIE_NAME)?.value;
  return verifyCookieToken(cookieVal, row.session_version);
}

export async function getPublicAiStatus(): Promise<AiVaultPublicStatus> {
  const row = await getRawAiVaultRow();
  if (!row) {
    return {
      configured: false,
      unlocked: false,
      canUseAi: false,
      provider: null,
      model: null,
      baseUrl: null,
      keyHint: null,
      requirePinForAi: true,
      updatedAt: null,
    };
  }

  const unlocked = await isOwnerUnlockedForRow(row);
  const canUseAi = unlocked || !row.require_pin_for_ai;

  return {
    configured: true,
    unlocked,
    canUseAi,
    provider: row.provider,
    model: row.model,
    baseUrl: unlocked ? row.base_url : null,
    keyHint: unlocked ? row.key_hint : null,
    requirePinForAi: row.require_pin_for_ai,
    updatedAt: unlocked ? row.updated_at : null,
  };
}

export function buildLanguageModel(
  provider: AiProviderId,
  modelId: string,
  apiKey: string,
  baseUrl?: string | null
): LanguageModel {
  switch (provider) {
    case "google": {
      const google = createGoogleGenerativeAI({ apiKey });
      return google(modelId);
    }
    case "openai": {
      const openai = createOpenAI({ apiKey });
      return openai(modelId);
    }
    case "anthropic": {
      const anthropic = createAnthropic({ apiKey });
      return anthropic(modelId);
    }
    case "openai-compatible": {
      const compat = createOpenAI({
        apiKey,
        baseURL: baseUrl?.trim() || undefined,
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
      maxOutputTokens: 16,
    });
  } catch (err) {
    const msg = sanitizeAiError(
      err instanceof Error ? err.message : "Connection test failed"
    );
    throw new Error(`AI provider rejected the credentials or model: ${msg}`);
  }
}

export async function saveAiVaultConfig(input: {
  provider: AiProviderId;
  model: string;
  baseUrl?: string | null;
  apiKey?: string;
  ownerPin?: string;
  currentPin?: string;
  requirePinForAi?: boolean;
  verifyConnection?: boolean;
}): Promise<{ status: AiVaultPublicStatus; sessionVersion: number }> {
  const existing = await getRawAiVaultRow();
  const alreadyUnlocked = await isOwnerUnlockedForRow(existing);

  if (existing) {
    const pinOk =
      Boolean(input.currentPin) &&
      verifyPin(input.currentPin!, existing.owner_pin_hash);
    if (!alreadyUnlocked && !pinOk) {
      throw new Error("OWNER_AUTH_REQUIRED");
    }
  }

  let plaintextKey: string;
  let encryptedKey: string;
  let keyHint: string;

  if (input.apiKey && input.apiKey.trim()) {
    plaintextKey = input.apiKey.trim();
    encryptedKey = encryptApiKey(plaintextKey);
    keyHint = makeKeyHint(plaintextKey);
  } else if (existing) {
    plaintextKey = decryptApiKey(existing.encrypted_key);
    encryptedKey = existing.encrypted_key;
    keyHint = existing.key_hint;
  } else {
    throw new Error("An AI API key is required.");
  }

  if (input.verifyConnection !== false) {
    await testProviderConnection({
      provider: input.provider,
      model: input.model.trim(),
      apiKey: plaintextKey,
      baseUrl: input.baseUrl,
    });
  }

  let ownerPinHash: string;
  let sessionVersion = existing?.session_version ?? 1;

  if (input.ownerPin && input.ownerPin.trim()) {
    if (input.ownerPin.trim().length < 4) {
      throw new Error("Owner PIN must be at least 4 characters.");
    }
    ownerPinHash = hashPin(input.ownerPin.trim());
    if (existing) {
      sessionVersion = existing.session_version + 1;
    }
  } else if (existing) {
    ownerPinHash = existing.owner_pin_hash;
  } else {
    throw new Error(
      "Please set an Owner PIN (at least 4 characters) to protect your API key."
    );
  }

  const requirePinForAi =
    typeof input.requirePinForAi === "boolean"
      ? input.requirePinForAi
      : (existing?.require_pin_for_ai ?? true);

  const sb = getSupabaseServerClient();
  const { data, error } = await sb
    .from("ai_vault")
    .upsert(
      {
        id: 1,
        provider: input.provider,
        model: input.model.trim(),
        base_url:
          input.provider === "openai-compatible"
            ? input.baseUrl?.trim() || null
            : null,
        encrypted_key: encryptedKey,
        key_hint: keyHint,
        owner_pin_hash: ownerPinHash,
        require_pin_for_ai: requirePinForAi,
        session_version: sessionVersion,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    )
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`Failed to save AI configuration: ${error?.message ?? "unknown"}`);
  }

  const saved = data as RawAiVaultRow;
  return {
    sessionVersion: saved.session_version,
    status: {
      configured: true,
      unlocked: true,
      canUseAi: true,
      provider: saved.provider,
      model: saved.model,
      baseUrl: saved.base_url,
      keyHint: saved.key_hint,
      requirePinForAi: saved.require_pin_for_ai,
      updatedAt: saved.updated_at,
    },
  };
}

export async function verifyAndUnlockVault(
  pin: string
): Promise<{ ok: boolean; status: AiVaultPublicStatus; sessionVersion?: number }> {
  const row = await getRawAiVaultRow();
  if (!row) {
    return {
      ok: false,
      status: await getPublicAiStatus(),
    };
  }
  const match = verifyPin(pin.trim(), row.owner_pin_hash);
  if (!match) {
    return {
      ok: false,
      status: await getPublicAiStatus(),
    };
  }

  return {
    ok: true,
    sessionVersion: row.session_version,
    status: {
      configured: true,
      unlocked: true,
      canUseAi: true,
      provider: row.provider,
      model: row.model,
      baseUrl: row.base_url,
      keyHint: row.key_hint,
      requirePinForAi: row.require_pin_for_ai,
      updatedAt: row.updated_at,
    },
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

export async function deleteAiVaultConfig(pin?: string): Promise<void> {
  const row = await getRawAiVaultRow();
  if (!row) return;
  const unlocked = await isOwnerUnlockedForRow(row);
  const pinOk = Boolean(pin) && verifyPin(pin!.trim(), row.owner_pin_hash);
  if (!unlocked && !pinOk) {
    throw new Error("OWNER_AUTH_REQUIRED");
  }

  const sb = getSupabaseServerClient();
  const { error } = await sb.from("ai_vault").delete().eq("id", 1);
  if (error) {
    throw new Error(`Failed to remove AI key: ${error.message}`);
  }
}

export type ResolvedAiHandle =
  | {
      state: "ready";
      model: LanguageModel;
      provider: AiProviderId;
      modelId: string;
    }
  | {
      state: "locked";
      provider: AiProviderId;
      modelId: string;
    }
  | {
      state: "unconfigured";
    };

export async function resolveConfiguredAiModel(): Promise<ResolvedAiHandle> {
  const row = await getRawAiVaultRow();
  if (!row) {
    return { state: "unconfigured" };
  }

  const unlocked = await isOwnerUnlockedForRow(row);
  if (row.require_pin_for_ai && !unlocked) {
    return {
      state: "locked",
      provider: row.provider,
      modelId: row.model,
    };
  }

  const plaintextKey = decryptApiKey(row.encrypted_key);
  const model = buildLanguageModel(
    row.provider,
    row.model,
    plaintextKey,
    row.base_url
  );

  return {
    state: "ready",
    model,
    provider: row.provider,
    modelId: row.model,
  };
}
