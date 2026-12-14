import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, getPublicOrigin } from "@/app/lib/auth";

export async function POST(req: NextRequest) {
  const origin = getPublicOrigin(req);
  const res = NextResponse.json({ ok: true, redirectTo: `${origin}/login` });
  res.cookies.delete(SESSION_COOKIE_NAME);
  return res;
}
