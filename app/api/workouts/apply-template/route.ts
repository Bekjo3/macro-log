import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { requireApiSession } from "@/app/lib/auth";
import {
  isValidIsoDate,
  parseFiniteNumber,
  readJsonObject,
} from "@/app/lib/api-utils";
import { getLocalIsoDate } from "@/app/lib/date";
import {
  findBestCatalogExercise,
  insertSetsAndSync,
  type ResolvedSetInput,
} from "@/app/lib/workout-sets";
import { WORKOUT_TEMPLATES } from "@/app/lib/workout-templates";

export async function POST(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;

  try {
    const parsedBody = await readJsonObject(req);
    if (!parsedBody.ok) return parsedBody.response;

    const { templateId, date, workoutLogId, items } = parsedBody.data;
    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: "Select at least one exercise to log." },
        { status: 400 }
      );
    }

    const template = WORKOUT_TEMPLATES.find((t) => t.id === templateId);
    const trimmedItems = items.slice(0, 30);

    const exactNames = trimmedItems
      .map((item) =>
        item && typeof item === "object"
          ? String((item as Record<string, unknown>).exerciseName || "").trim()
          : ""
      )
      .filter(Boolean);

    const exactRows = await prisma.exercise.findMany({
      where: { name: { in: exactNames } },
      select: { id: true, name: true },
    });
    const exactByName = new Map(
      exactRows.map((row) => [row.name.toLowerCase(), row.id])
    );

    const resolved: ResolvedSetInput[] = [];
    for (const raw of trimmedItems) {
      if (!raw || typeof raw !== "object") continue;
      const obj = raw as Record<string, unknown>;
      const name = String(obj.exerciseName || "").trim();
      if (!name) continue;

      let exerciseId = exactByName.get(name.toLowerCase());
      if (!exerciseId) {
        const fallback = await findBestCatalogExercise(name);
        if (!fallback) continue;
        exerciseId = fallback.id;
      }

      const safeSets = parseFiniteNumber(obj.sets, { min: 1, max: 100 }) ?? 1;
      const safeReps = parseFiniteNumber(obj.reps, { min: 1, max: 500 });
      const safeWeight = parseFiniteNumber(obj.weightKg, { min: 0, max: 2000 });

      resolved.push({
        exerciseId,
        sets: Math.round(safeSets),
        reps: safeReps !== null ? Math.round(safeReps) : null,
        weightKg: safeWeight,
      });
    }

    if (resolved.length === 0) {
      return NextResponse.json(
        { error: "None of the selected exercises matched the catalog." },
        { status: 400 }
      );
    }

    const targetDate =
      typeof date === "string" && isValidIsoDate(date)
        ? date
        : getLocalIsoDate();

    let targetWorkoutId: number | null = null;
    if (workoutLogId !== undefined && workoutLogId !== null && workoutLogId !== "") {
      const parsedId = parseInt(String(workoutLogId), 10);
      if (isNaN(parsedId) || parsedId < 1) {
        return NextResponse.json(
          { error: "Invalid workoutLogId." },
          { status: 400 }
        );
      }
      const existing = await prisma.workoutLog.findUnique({
        where: { id: parsedId },
        select: { id: true },
      });
      if (!existing) {
        return NextResponse.json(
          { error: "Target workout not found." },
          { status: 404 }
        );
      }
      targetWorkoutId = existing.id;
    }

    if (!targetWorkoutId) {
      const totalSets = resolved.reduce((sum, item) => sum + item.sets, 0);
      const durationMinutes = Math.max(10, Math.min(90, totalSets * 3));
      const existingQuick = await prisma.workoutLog.findFirst({
        where: { date: targetDate, source: "quick_sets" },
        orderBy: { id: "desc" },
        select: { id: true },
      });

      if (existingQuick) {
        targetWorkoutId = existingQuick.id;
      } else {
        const createdWorkout = await prisma.workoutLog.create({
          data: {
            date: targetDate,
            workoutType: template ? template.label : "Quick Sets",
            activeCalories: 0,
            totalCalories: 0,
            durationMinutes,
            source: "quick_sets",
            rawSummary: template
              ? `Logged from template: ${template.label} (${resolved.length} exercises)`
              : `Logged from workout template (${resolved.length} exercises)`,
          },
          select: { id: true },
        });
        targetWorkoutId = createdWorkout.id;
      }
    }

    const { created, workoutLog } = await insertSetsAndSync(
      targetWorkoutId,
      resolved
    );
    return NextResponse.json({ created, workoutLog }, { status: 201 });
  } catch (err: unknown) {
    console.error("Error applying workout template:", err);
    return NextResponse.json(
      { error: "Failed to log workout template." },
      { status: 500 }
    );
  }
}
