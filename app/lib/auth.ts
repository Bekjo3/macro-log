import crypto from "crypto";

export const SESSION_COOKIE_NAME = "macrolog_session";
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days

export function getAccessPassword(): string {
  return process.env.APP_ACCESS_PASSWORD?.trim() || "";
}

export function isAuthEnabled(): boolean {
  return getAccessPassword().length > 0;
}

function getSigningSecret(): string {
  return process.env.AUTH_SECRET?.trim() || getAccessPassword();
}

export function verifyPassword(candidate: string): boolean {
  const expected = getAccessPassword();
  if (!expected) return true;
  return timingSafeEqualStrings(candidate, expected);
}

export function verifyWebhookSecret(candidate: string | null): boolean {
  const expected = process.env.HEALTH_WEBHOOK_SECRET?.trim() || "";
  if (!expected || !candidate) return false;
  return timingSafeEqualStrings(candidate, expected);
}

function timingSafeEqualStrings(aStr: string, bStr: string): boolean {
  const a = Buffer.from(aStr);
  const b = Buffer.from(bStr);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createSessionToken(): string {
  const expiresAt = Date.now() + SESSION_MAX_AGE_SEC * 1000;
  const payload = `owner:${expiresAt}`;
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("hex");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!isAuthEnabled()) return true;
  if (!token) return false;

  const dotIdx = token.lastIndexOf(".");
  if (dotIdx <= 0) return false;

  const payload = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);

  const parts = payload.split(":");
  if (parts.length !== 2 || parts[0] !== "owner") return false;
  const expiresAt = Number(parts[1]);
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return false;

  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("hex");

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
