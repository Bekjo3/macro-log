import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  createSessionToken,
  isAuthEnabled,
  verifyPassword,
} from "@/app/lib/auth";
import { readJsonObject } from "@/app/lib/api-utils";

const IP_WINDOW_MS = 5 * 60 * 1000;
const MAX_IP_FAILURES = 8;

const GLOBAL_WINDOW_MS = 10 * 60 * 1000;
const MAX_GLOBAL_FAILURES = 15;

const failedByIp = new Map<string, number[]>();
let globalFailedTimestamps: number[] = [];

function getClientKey(req: NextRequest): string {
  const azureIp = req.headers.get("x-azure-clientip")?.trim();
  if (azureIp) return azureIp;

  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    // Use rightmost entry appended by upstream proxy rather than client-spoofable leftmost IP
    const parts = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return req.headers.get("x-real-ip")?.trim() || "local";
}

function pruneWindow(timestamps: number[], windowMs: number, now: number): number[] {
  return timestamps.filter((ts) => now - ts < windowMs);
}

export async function POST(req: NextRequest) {
  if (!isAuthEnabled()) {
    return NextResponse.json({ ok: true });
  }

  const now = Date.now();
  const clientKey = getClientKey(req);

  globalFailedTimestamps = pruneWindow(globalFailedTimestamps, GLOBAL_WINDOW_MS, now);
  if (globalFailedTimestamps.length >= MAX_GLOBAL_FAILURES) {
    const oldest = globalFailedTimestamps[0];
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldest + GLOBAL_WINDOW_MS - now) / 1000)
    );
    return NextResponse.json(
      { error: "Login temporarily locked due to repeated failed attempts." },
      {
        status: 429,
        headers: { "Retry-After": String(retryAfterSec) },
      }
    );
  }

  const ipRecent = pruneWindow(failedByIp.get(clientKey) || [], IP_WINDOW_MS, now);
  if (ipRecent.length === 0) {
    failedByIp.delete(clientKey);
  } else {
    failedByIp.set(clientKey, ipRecent);
  }

  if (ipRecent.length >= MAX_IP_FAILURES) {
    const oldest = ipRecent[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + IP_WINDOW_MS - now) / 1000));
    return NextResponse.json(
      { error: "Too many failed login attempts. Try again later." },
      {
        status: 429,
        headers: { "Retry-After": String(retryAfterSec) },
      }
    );
  }

  const parsed = await readJsonObject(req);
  if (!parsed.ok) return parsed.response;

  const password = String(parsed.data.password || "");
  if (!verifyPassword(password)) {
    ipRecent.push(now);
    failedByIp.set(clientKey, ipRecent);
    globalFailedTimestamps.push(now);
    return NextResponse.json(
      { error: "Incorrect access passcode." },
      { status: 401 }
    );
  }

  failedByIp.delete(clientKey);
  globalFailedTimestamps = [];

  const isHttps =
    req.nextUrl.protocol === "https:" ||
    req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https";

  const token = createSessionToken();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
