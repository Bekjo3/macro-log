import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import {
  normalizeHealthJsonPayload,
  parseAppleHealthXml,
  NormalizedHealthWorkout,
} from "@/app/lib/health-import";

export async function POST(req: NextRequest) {
  try {
    const webhookSecret = process.env.HEALTH_WEBHOOK_SECRET;
    if (webhookSecret) {
      const provided = req.headers.get("x-webhook-secret");
      if (provided !== webhookSecret) {
        return NextResponse.json(
          { error: "Unauthorized webhook secret." },
          { status: 401 }
        );
      }
    }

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
      const text = await file.text();
      if (file.name.endsWith(".json")) {
        workoutsToImport = normalizeHealthJsonPayload(JSON.parse(text));
      } else {
        workoutsToImport = parseAppleHealthXml(text);
      }
    } else if (contentType.includes("text/xml") || contentType.includes("application/xml")) {
      const xmlText = await req.text();
      workoutsToImport = parseAppleHealthXml(xmlText);
    } else {
      const jsonBody = await req.json();
      workoutsToImport = normalizeHealthJsonPayload(jsonBody);
    }

    if (workoutsToImport.length === 0) {
      return NextResponse.json(
        { error: "No valid workouts found in the uploaded Apple Health payload." },
        { status: 400 }
      );
    }

    const created = [];
    for (const w of workoutsToImport) {
      const saved = await prisma.workoutLog.create({
        data: {
          date: w.date,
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
      { importedCount: created.length, workouts: created },
      { status: 201 }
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
