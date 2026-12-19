import crypto from "node:crypto";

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

export function encryptSecret(plaintext: string): string {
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

export function decryptSecret(payload: string): string {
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

export function makeSecretHint(secret: string): string {
  const clean = secret.trim();
  if (clean.length < 8) return "••••";
  return `••••${clean.slice(-4)}`;
}
