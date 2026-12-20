import crypto from "crypto";
import { NextResponse, type NextRequest } from "next/server";

export const SESSION_COOKIE_NAME = "macrolog_session";
export const OAUTH_STATE_COOKIE_NAME = "macrolog_oauth_state";
export const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days

export function getAccessPassword(): string {
  return process.env.APP_ACCESS_PASSWORD?.trim() || "";
}

export function getGoogleClientId(): string {
  return process.env.GOOGLE_CLIENT_ID?.trim() || "";
}

export function getGoogleClientSecret(): string {
  return process.env.GOOGLE_CLIENT_SECRET?.trim() || "";
}

export function getOwnerEmails(): string[] {
  const raw = process.env.OWNER_EMAIL?.trim() || "";
  if (!raw) return [];
  return raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isPasswordAuthEnabled(): boolean {
  return getAccessPassword().length > 0;
}

export function isGoogleAuthEnabled(): boolean {
  return getGoogleClientId().length > 0 && getGoogleClientSecret().length > 0;
}

export function isAuthConfigured(): boolean {
  return (
    isPasswordAuthEnabled() ||
    isGoogleAuthEnabled() ||
    getGoogleClientId().length > 0 ||
    getOwnerEmails().length > 0
  );
}

export function isAuthEnabled(): boolean {
  // Fail closed in production so missing env vars never leave the app open.
  if (process.env.NODE_ENV === "production") return true;
  return isAuthConfigured();
}

export function isAllowedOwnerEmail(email: string | undefined | null): boolean {
  if (!email) return false;
  const allowed = getOwnerEmails();
  if (allowed.length === 0) return false; // Fail closed when OWNER_EMAIL is not configured
  const normalized = email.trim().toLowerCase();
  return allowed.some((entry) => timingSafeEqualStrings(normalized, entry));
}

function getSigningSecret(): string | null {
  const configured =
    process.env.AUTH_SECRET?.trim() ||
    getGoogleClientSecret() ||
    getAccessPassword();
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") return null;
  return "macrolog-fallback-dev";
}

export function verifyPassword(candidate: string): boolean {
  const expected = getAccessPassword();
  if (!expected) return false;
  return timingSafeEqualStrings(candidate, expected);
}

export function verifyWebhookSecret(candidate: string | null): boolean {
  const expected = process.env.HEALTH_WEBHOOK_SECRET?.trim() || "";
  if (!expected || !candidate) return false;
  return timingSafeEqualStrings(candidate, expected);
}

export function timingSafeEqualStrings(aStr: string, bStr: string): boolean {
  const a = Buffer.from(aStr);
  const b = Buffer.from(bStr);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function isHttpsRequest(req: NextRequest): boolean {
  return (
    req.nextUrl.protocol === "https:" ||
    req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https"
  );
}

export function getPublicOrigin(req: NextRequest): string {
  const explicit = process.env.APP_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");

  const host =
    req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    req.headers.get("host")?.trim() ||
    req.nextUrl.host;
  const proto = isHttpsRequest(req) ? "https" : "http";
  return `${proto}://${host}`;
}

export function buildSessionCookieOptions(req: NextRequest, maxAge = SESSION_MAX_AGE_SEC) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isHttpsRequest(req),
    path: "/",
    maxAge,
  };
}

export function createSessionToken(subject = "owner"): string {
  const signingSecret = getSigningSecret();
  if (!signingSecret) {
    throw new Error("Session signing secret is not configured.");
  }
  const expiresAt = Date.now() + SESSION_MAX_AGE_SEC * 1000;
  const cleanSub = subject.replace(/[^a-zA-Z0-9._@-]/g, "");
  const payload = `owner:${cleanSub}:${expiresAt}`;
  const sig = crypto
    .createHmac("sha256", signingSecret)
    .update(payload)
    .digest("hex");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!isAuthEnabled()) return true;
  if (!token) return false;

  const signingSecret = getSigningSecret();
  if (!signingSecret) return false;

  const dotIdx = token.lastIndexOf(".");
  if (dotIdx <= 0) return false;

  const payload = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);

  const parts = payload.split(":");
  if (parts.length !== 3 || parts[0] !== "owner") return false;
  const expiresAt = Number(parts[2]);
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return false;

  const expectedSig = crypto
    .createHmac("sha256", signingSecret)
    .update(payload)
    .digest("hex");

  return timingSafeEqualStrings(providedSig, expectedSig);
}

/**
 * Enforces an authenticated owner session cookie inside API route handlers
 * as defense-in-depth alongside edge gating in proxy.ts.
 */
export function requireApiSession(req: NextRequest): NextResponse | null {
  if (!isAuthEnabled()) return null;
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (verifySessionToken(token)) return null;
  return NextResponse.json(
    { error: "Authentication required." },
    { status: 401 }
  );
}
