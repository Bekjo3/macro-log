import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import {
  normalizeHealthJsonPayload,
  parseAppleHealthXml,
  NormalizedHealthWorkout,
} from "@/app/lib/health-import";
import {
  SESSION_COOKIE_NAME,
  isAuthEnabled,
  verifySessionToken,
  verifyWebhookSecret,
} from "@/app/lib/auth";
import { createFailureRateLimiter } from "@/app/lib/rate-limit";

const MAX_IMPORT_BYTES = 20 * 1024 * 1024; // 20 MB

const webhookLimiter = createFailureRateLimiter({
  ipWindowMs: 5 * 60 * 1000, // 5 minutes (in milliseconds)
  maxIpFailures: 10,
  globalWindowMs: 10 * 60 * 1000, // 10 minutes (in milliseconds)
  maxGlobalFailures: 25,
  ipLockedMessage: "Too many failed webhook authentication attempts. Try again later.",
  globalLockedMessage: "Webhook authentication temporarily locked due to repeated failures.",
});

function isAuthorizedImportRequest(req: NextRequest): boolean {
  const webhookSecret = process.env.HEALTH_WEBHOOK_SECRET?.trim();
  const hasSessionCookie =
    isAuthEnabled() &&
    verifySessionToken(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  const hasWebhookSecret = verifyWebhookSecret(
    req.headers.get("x-webhook-secret")
  );
  if (!webhookSecret) {
    return !isAuthEnabled() || hasSessionCookie;
  }
  return hasSessionCookie || hasWebhookSecret;
}

export async function GET(req: NextRequest) {
  const limited = webhookLimiter.check(req);
  if (limited) return limited;

  if (!isAuthorizedImportRequest(req)) {
    webhookLimiter.recordFailure(req);
    return NextResponse.json(
      { error: "Unauthorized webhook secret." },
      { status: 401 }
    );
  }
  webhookLimiter.clear(req);
  return NextResponse.json({ ok: true, status: "ready" });
}

export async function POST(req: NextRequest) {
  try {
    const limited = webhookLimiter.check(req);
    if (limited) return limited;

    const contentLength = Number(req.headers.get("content-length") || 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_IMPORT_BYTES) {
      return NextResponse.json(
        { error: "Uploaded Health payload exceeds 20 MB limit." },
        { status: 413 }
      );
    }

    if (!isAuthorizedImportRequest(req)) {
      webhookLimiter.recordFailure(req);
      return NextResponse.json(
        { error: "Unauthorized webhook secret." },
        { status: 401 }
      );
    }
    webhookLimiter.clear(req);

    const contentType = req.headers.get("content-type") || "";
    let workoutsToImport: NormalizedHealthWorkout[] = [];

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      if (!file || typeof file === "string") {
        return NextResponse.json(
          { error: "Upload an Apple Health export.xml file." },
          { status: 400 }
        );
      }
      if (file.size > MAX_IMPORT_BYTES) {
        return NextResponse.json(
          { error: "Uploaded file exceeds 20 MB limit." },
          { status: 413 }
        );
      }
      const text = await file.text();
      if (file.name.endsWith(".json")) {
        let parsedJson: unknown;
        try {
          parsedJson = JSON.parse(text);
        } catch {
          return NextResponse.json(
            { error: "Invalid JSON inside uploaded file." },
            { status: 400 }
          );
        }
        workoutsToImport = normalizeHealthJsonPayload(parsedJson);
      } else {
        workoutsToImport = parseAppleHealthXml(text);
      }
    } else if (contentType.includes("text/xml") || contentType.includes("application/xml")) {
      const xmlText = await req.text();
      if (Buffer.byteLength(xmlText, "utf8") > MAX_IMPORT_BYTES) {
        return NextResponse.json(
          { error: "XML payload exceeds 20 MB limit." },
          { status: 413 }
        );
      }
      workoutsToImport = parseAppleHealthXml(xmlText);
    } else {
      let jsonBody: unknown;
      try {
        jsonBody = await req.json();
      } catch {
        return NextResponse.json(
          { error: "Malformed JSON request body." },
          { status: 400 }
        );
      }
      workoutsToImport = normalizeHealthJsonPayload(jsonBody);
    }

    if (workoutsToImport.length === 0) {
      return NextResponse.json(
        { error: "No valid workouts found in the uploaded Apple Health payload." },
        { status: 400 }
      );
    }

    const created = [];
    let skippedCount = 0;

    for (const w of workoutsToImport) {
      const existing = w.externalId
        ? await prisma.workoutLog.findUnique({
            where: { externalId: w.externalId },
            select: { id: true },
          })
        : await prisma.workoutLog.findFirst({
            where: {
              source: "apple_health",
              date: w.date,
              workoutType: w.workoutType,
              durationMinutes: w.durationMinutes,
              activeCalories: w.activeCalories,
            },
            select: { id: true },
          });

      if (existing) {
        skippedCount += 1;
        continue;
      }

      const saved = await prisma.workoutLog.create({
        data: {
          ...(w.externalId ? { externalId: w.externalId } : {}),
          date: w.date,
          ...(w.performedAt ? { performedAt: new Date(w.performedAt) } : {}),
          workoutType: w.workoutType,
          activeCalories: w.activeCalories,
          totalCalories: w.totalCalories,
          durationMinutes: w.durationMinutes,
          avgHeartRate: w.avgHeartRate,
          elevationGainM: w.elevationGainM,
          source: "apple_health",
          rawSummary: w.rawSummary,
          ...(w.laps.length > 0
            ? {
                laps: {
                  create: w.laps.map((l) => ({
                    lapNumber: l.lapNumber,
                    strokeType: l.strokeType,
                    durationSec: l.durationSec,
                    distanceM: l.distanceM,
                    strokeCount: l.strokeCount ?? null,
                    restSec: l.restSec ?? null,
                    userCorrected: false,
                  })),
                },
              }
            : {}),
          ...(w.splits.length > 0
            ? {
                splits: {
                  create: w.splits.map((s) => ({
                    splitNumber: s.splitNumber,
                    distanceM: s.distanceM,
                    durationSec: s.durationSec,
                    avgHeartRate: s.avgHeartRate ?? null,
                    elevationGainM: s.elevationGainM ?? null,
                  })),
                },
              }
            : {}),
        },
        include: {
          laps: true,
          splits: true,
        },
      });
      created.push(saved);
    }

    return NextResponse.json(
      {
        importedCount: created.length,
        skippedCount,
        workouts: created,
      },
      { status: created.length > 0 ? 201 : 200 }
    );
  } catch (err: unknown) {
    const error = err as Error;
    console.error("Error importing Apple Health workouts:", error);
    return NextResponse.json(
      { error: error.message || "Failed to import Apple Health data." },
      { status: 500 }
    );
  }
}
