import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  createSessionToken,
  isAuthEnabled,
  verifyPassword,
} from "@/app/lib/auth";
import { readJsonObject } from "@/app/lib/api-utils";

const WINDOW_MS = 5 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 8;
const failedAttempts = new Map<string, number[]>();

function getClientKey(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip")?.trim() || "local";
}

function getRecentFailures(key: string, now: number): number[] {
  const recent = (failedAttempts.get(key) || []).filter((ts) => now - ts < WINDOW_MS);
  if (recent.length === 0) {
    failedAttempts.delete(key);
  } else {
    failedAttempts.set(key, recent);
  }
  return recent;
}

export async function POST(req: NextRequest) {
  if (!isAuthEnabled()) {
    return NextResponse.json({ ok: true });
  }

  const now = Date.now();
  const clientKey = getClientKey(req);
  const recentFailures = getRecentFailures(clientKey, now);

  if (recentFailures.length >= MAX_FAILED_ATTEMPTS) {
    const oldest = recentFailures[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000));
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
    recentFailures.push(now);
    failedAttempts.set(clientKey, recentFailures);
    return NextResponse.json(
      { error: "Incorrect access passcode." },
      { status: 401 }
    );
  }

  failedAttempts.delete(clientKey);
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
