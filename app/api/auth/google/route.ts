import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  OAUTH_STATE_COOKIE_NAME,
  buildSessionCookieOptions,
  getGoogleClientId,
  getPublicOrigin,
  isGoogleAuthEnabled,
} from "@/app/lib/auth";

export async function GET(req: NextRequest) {
  const origin = getPublicOrigin(req);

  if (!isGoogleAuthEnabled()) {
    return NextResponse.redirect(`${origin}/login?error=oauth_not_configured`);
  }

  const nextParam = req.nextUrl.searchParams.get("next") || "/";
  const safeNext =
    nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/";

  const nonce = crypto.randomBytes(24).toString("hex");
  const statePayload = JSON.stringify({ nonce, next: safeNext });
  const encodedState = Buffer.from(statePayload).toString("base64url");

  const redirectUri = `${origin}/api/auth/google/callback`;
  const googleAuthUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  googleAuthUrl.searchParams.set("client_id", getGoogleClientId());
  googleAuthUrl.searchParams.set("redirect_uri", redirectUri);
  googleAuthUrl.searchParams.set("response_type", "code");
  googleAuthUrl.searchParams.set("scope", "openid email profile");
  googleAuthUrl.searchParams.set("state", nonce);
  googleAuthUrl.searchParams.set("prompt", "select_account");

  const res = NextResponse.redirect(googleAuthUrl.toString());
  res.cookies.set(
    OAUTH_STATE_COOKIE_NAME,
    encodedState,
    buildSessionCookieOptions(req, 60 * 10)
  );
  return res;
}
