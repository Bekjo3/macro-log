import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  buildSessionCookieOptions,
  createSessionToken,
  isGoogleAuthEnabled,
  isPasswordAuthEnabled,
  verifyPassword,
} from "@/app/lib/auth";
import { readJsonObject } from "@/app/lib/api-utils";
import { createFailureRateLimiter } from "@/app/lib/rate-limit";

const loginLimiter = createFailureRateLimiter({
  ipWindowMs: 5 * 60 * 1000, // 5 minutes (in milliseconds)
  maxIpFailures: 8,
  globalWindowMs: 10 * 60 * 1000, // 10 minutes (in milliseconds)
  maxGlobalFailures: 15,
  ipLockedMessage: "Too many failed login attempts. Try again later.",
  globalLockedMessage: "Login temporarily locked due to repeated failed attempts.",
});

export async function GET() {
  return NextResponse.json({
    googleEnabled: isGoogleAuthEnabled(),
    passwordEnabled: isPasswordAuthEnabled(),
  });
}

export async function POST(req: NextRequest) {
  if (!isPasswordAuthEnabled()) {
    return NextResponse.json(
      { error: "Passcode login is disabled. Sign in with Google." },
      { status: 403 }
    );
  }

  const limited = loginLimiter.check(req);
  if (limited) return limited;

  const parsed = await readJsonObject(req);
  if (!parsed.ok) return parsed.response;

  const password = String(parsed.data.password || "");
  if (!verifyPassword(password)) {
    loginLimiter.recordFailure(req);
    return NextResponse.json(
      { error: "Incorrect access passcode." },
      { status: 401 }
    );
  }

  loginLimiter.clear(req);

  const token = createSessionToken("passcode");
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, token, buildSessionCookieOptions(req));
  return res;
}
