import { NextRequest, NextResponse } from "next/server";
import {
  OAUTH_STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  buildSessionCookieOptions,
  createSessionToken,
  getGoogleClientId,
  getGoogleClientSecret,
  getPublicOrigin,
  isAllowedOwnerEmail,
  isGoogleAuthEnabled,
  timingSafeEqualStrings,
} from "@/app/lib/auth";

export async function GET(req: NextRequest) {
  const origin = getPublicOrigin(req);

  const clearStateAndRedirect = (path: string) => {
    const res = NextResponse.redirect(`${origin}${path}`);
    res.cookies.delete(OAUTH_STATE_COOKIE_NAME);
    return res;
  };

  if (!isGoogleAuthEnabled()) {
    return clearStateAndRedirect("/login?error=oauth_not_configured");
  }

  const oauthError = req.nextUrl.searchParams.get("error");
  if (oauthError) {
    return clearStateAndRedirect("/login?error=oauth_denied");
  }

  const code = req.nextUrl.searchParams.get("code");
  const returnedState = req.nextUrl.searchParams.get("state") || "";
  const stateCookie = req.cookies.get(OAUTH_STATE_COOKIE_NAME)?.value;

  if (!code || !returnedState || !stateCookie) {
    return clearStateAndRedirect("/login?error=oauth_state");
  }

  let savedNonce = "";
  let safeNext = "/";
  try {
    const decoded = JSON.parse(
      Buffer.from(stateCookie, "base64url").toString("utf8")
    ) as { nonce?: string; next?: string };
    savedNonce = String(decoded.nonce || "");
    if (
      typeof decoded.next === "string" &&
      decoded.next.startsWith("/") &&
      !decoded.next.startsWith("//")
    ) {
      safeNext = decoded.next;
    }
  } catch {
    return clearStateAndRedirect("/login?error=oauth_state");
  }

  if (!savedNonce || !timingSafeEqualStrings(returnedState, savedNonce)) {
    return clearStateAndRedirect("/login?error=oauth_state");
  }

  try {
    const redirectUri = `${origin}/api/auth/google/callback`;
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: getGoogleClientId(),
        client_secret: getGoogleClientSecret(),
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      return clearStateAndRedirect("/login?error=oauth_token");
    }

    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      return clearStateAndRedirect("/login?error=oauth_token");
    }

    const userRes = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      }
    );
    if (!userRes.ok) {
      return clearStateAndRedirect("/login?error=oauth_userinfo");
    }

    const userInfo = (await userRes.json()) as {
      email?: string;
      email_verified?: boolean;
    };

    if (!userInfo.email_verified || !isAllowedOwnerEmail(userInfo.email)) {
      return clearStateAndRedirect("/login?error=unauthorized");
    }

    const sessionToken = createSessionToken(userInfo.email);
    const res = NextResponse.redirect(`${origin}${safeNext}`);
    res.cookies.delete(OAUTH_STATE_COOKIE_NAME);
    res.cookies.set(
      SESSION_COOKIE_NAME,
      sessionToken,
      buildSessionCookieOptions(req)
    );
    return res;
  } catch (err) {
    console.error("Google OAuth callback error:", err);
    return clearStateAndRedirect("/login?error=oauth_failed");
  }
}
