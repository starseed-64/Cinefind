import { cookies } from "next/headers";
import type { NextResponse } from "next/server";

export const APP_SESSION_COOKIE_NAME = "cinephind_session";
export const APP_SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days
const LEGACY_OWNER_COOKIE_NAME = "cinephind_owner";

const encoder = new TextEncoder();

export function isAppAuthConfigured(): boolean {
  return Boolean(process.env.APP_PASSWORD?.trim());
}

function getConfiguredPassword(): string {
  return process.env.APP_PASSWORD?.trim() ?? "";
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    const padded =
      input.replace(/-/g, "+").replace(/_/g, "/") +
      "=".repeat((4 - (input.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function sha256Bytes(value: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return new Uint8Array(digest);
}

async function getSessionHmacKey(): Promise<CryptoKey> {
  const secret = process.env.APP_DB_SECRET ?? "";
  const password = getConfiguredPassword();
  const keyMaterial = `cinephind-session-v1:${secret}:${password}`;
  const hash = await sha256Bytes(keyMaterial);
  return crypto.subtle.importKey(
    "raw",
    hash.buffer as ArrayBuffer,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
}

async function signPayload(payload: string): Promise<Uint8Array> {
  const key = await getSessionHmacKey();
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return new Uint8Array(sig);
}

export async function verifyAppPassword(candidate: string): Promise<boolean> {
  if (!isAppAuthConfigured()) return false;
  const expected = getConfiguredPassword();
  const [candidateHash, expectedHash] = await Promise.all([
    sha256Bytes(candidate),
    sha256Bytes(expected),
  ]);
  return timingSafeEqualBytes(candidateHash, expectedHash);
}

export async function createAppSessionToken(): Promise<string> {
  const expiresAtMs = Date.now() + APP_SESSION_MAX_AGE * 1000;
  const payload = `v1.${expiresAtMs}`;
  const sig = await signPayload(payload);
  return `${payload}.${bytesToBase64Url(sig)}`;
}

export async function verifyAppSessionToken(
  token: string | undefined
): Promise<boolean> {
  if (!isAppAuthConfigured() || !token) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const [, expStr, sigB64] = parts;
  const expiresAtMs = Number(expStr);
  if (!Number.isFinite(expiresAtMs) || Date.now() > expiresAtMs) return false;

  const actualSig = base64UrlToBytes(sigB64);
  if (!actualSig) return false;

  const expectedSig = await signPayload(`v1.${expStr}`);
  return timingSafeEqualBytes(actualSig, expectedSig);
}

export async function isCurrentSessionAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(APP_SESSION_COOKIE_NAME)?.value;
  return verifyAppSessionToken(token);
}

export function attachAppSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(APP_SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: APP_SESSION_MAX_AGE,
  });
}

export function clearAppSessionCookie(res: NextResponse): void {
  const base = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
  };
  res.cookies.set(APP_SESSION_COOKIE_NAME, "", base);
  res.cookies.set(LEGACY_OWNER_COOKIE_NAME, "", base);
}

export function sanitizeNextPath(next: string | null | undefined): string {
  if (!next || typeof next !== "string") return "/";
  const trimmed = next.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed === "/login" ||
    trimmed.startsWith("/login?")
  ) {
    return "/";
  }
  return trimmed;
}
