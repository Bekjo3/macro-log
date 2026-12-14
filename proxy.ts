import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  SESSION_COOKIE_NAME,
  isAuthEnabled,
  verifySessionToken,
  verifyWebhookSecret,
} from "@/app/lib/auth";

const PUBLIC_PATHS = new Set([
  "/login",
  "/api/auth/login",
  "/api/auth/google",
  "/api/auth/google/callback",
  "/api/auth/logout",
  "/icon.png",
  "/apple-icon.png",
  "/favicon.ico",
  "/macrolog-logo.svg",
]);

export function proxy(request: NextRequest) {
  if (!isAuthEnabled()) {
    return NextResponse.next();
  }

  const rawPath = request.nextUrl.pathname;
  const pathname = rawPath.replace(/\/+$/, "") || "/";
  const { search } = request.nextUrl;

  if (PUBLIC_PATHS.has(pathname)) {
    return NextResponse.next();
  }

  // Allow Apple Health Shortcut / Health Auto Export webhook requests only when secret matches
  if (
    pathname === "/api/workouts/import-health" &&
    verifyWebhookSecret(request.headers.get("x-webhook-secret"))
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (verifySessionToken(token)) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/") || pathname === "/api") {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const loginUrl = new URL("/login", request.url);
  if (pathname !== "/") {
    loginUrl.searchParams.set("next", `${pathname}${search}`);
  }
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
