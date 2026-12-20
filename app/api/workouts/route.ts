import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import {
  findBestCatalogExercise,
  syncWorkoutVolumeAndMuscles,
} from "@/app/lib/workout-sets";
import {
  isPrismaNotFoundError,
  isValidIsoDate,
  parseFiniteNumber,
  readJsonObject,
} from "@/app/lib/api-utils";
import { getLocalIsoDate } from "@/app/lib/date";
import { requireApiSession } from "@/app/lib/auth";

export async function GET(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const workouts = await prisma.workoutLog.findMany({
      include: {
        sets: {
          include: { exercise: true },
          orderBy: { id: "asc" },
        },
        laps: { orderBy: { lapNumber: "asc" } },
        splits: { orderBy: { splitNumber: "asc" } },
      },
      orderBy: [{ date: "desc" }, { id: "desc" }],
    });
    return NextResponse.json({ workouts });
  } catch (err: unknown) {
    const error = err as Error;
    console.error("Error fetching workouts:", error);
    return NextResponse.json(
      { error: error.message || "Failed to fetch workouts." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const parsed = await readJsonObject(req);
    if (!parsed.ok) return parsed.response;

    const {
      date,
      workoutType,
      activeCalories,
      totalCalories,
      durationMinutes,
      avgHeartRate,
      totalVolumeKg,
      muscleGroups,
      elevationGainM,
      extractedExercises,
      rawSummary,
    } = parsed.data;

    if (!workoutType || activeCalories === undefined || durationMinutes === undefined) {
      return NextResponse.json(
        { error: "Missing required workout fields." },
        { status: 400 }
      );
    }

    const todayDate = getLocalIsoDate();
    const safeDate =
      typeof date === "string" && isValidIsoDate(date) ? date : todayDate;

    const safeActive = parseFiniteNumber(activeCalories, { min: 0, max: 20000 });
    const safeDuration = parseFiniteNumber(durationMinutes, { min: 1, max: 1440 });
    if (safeActive === null || safeDuration === null) {
      return NextResponse.json(
        { error: "activeCalories and durationMinutes must be valid numbers." },
        { status: 400 }
      );
    }

    const safeTotal = parseFiniteNumber(totalCalories, { min: 0, max: 25000 });
    const safeHr = parseFiniteNumber(avgHeartRate, { min: 20, max: 260 });
    const safeVol = parseFiniteNumber(totalVolumeKg, { min: 0, max: 500000 });
    const safeElev = parseFiniteNumber(elevationGainM, { min: 0, max: 20000 });

    const workoutLog = await prisma.workoutLog.create({
      data: {
        date: safeDate,
        ...(safeDate === todayDate ? { performedAt: new Date() } : {}),
        workoutType: String(workoutType).trim().slice(0, 120),
        activeCalories: Math.round(safeActive),
        totalCalories: Math.round(safeTotal ?? safeActive),
        durationMinutes: Math.max(1, Math.round(safeDuration)),
        avgHeartRate: safeHr !== null ? Math.round(safeHr) : null,
        totalVolumeKg: safeVol !== null ? Math.round(safeVol) : null,
        muscleGroups: muscleGroups ? String(muscleGroups).trim().slice(0, 500) : null,
        elevationGainM: safeElev !== null ? Math.round(safeElev) : null,
        rawSummary: rawSummary ? String(rawSummary).slice(0, 2000) : "Saved workout",
      },
    });

    if (Array.isArray(extractedExercises) && extractedExercises.length > 0) {
      for (const item of extractedExercises.slice(0, 100)) {
        if (!item || typeof item !== "object" || !("name" in item) || !item.name) continue;
        const matched = await findBestCatalogExercise(String(item.name));
        if (!matched) continue;
        const setCount = parseFiniteNumber((item as Record<string, unknown>).sets, { min: 1, max: 100 });
        const repCount = parseFiniteNumber((item as Record<string, unknown>).reps, { min: 1, max: 500 });
        const wKg = parseFiniteNumber((item as Record<string, unknown>).weightKg, { min: 0, max: 2000 });
        await prisma.workoutExerciseSet.create({
          data: {
            workoutLogId: workoutLog.id,
            exerciseId: matched.id,
            sets: Math.round(setCount ?? 1),
            reps: repCount !== null ? Math.round(repCount) : null,
            weightKg: wKg,
          },
        });
      }
      await syncWorkoutVolumeAndMuscles(workoutLog.id);
    }

    const fullWorkout = await prisma.workoutLog.findUnique({
      where: { id: workoutLog.id },
      include: { sets: { include: { exercise: true } } },
    });

    return NextResponse.json({ workoutLog: fullWorkout }, { status: 201 });
  } catch (err: unknown) {
    console.error("Error saving workout:", err);
    return NextResponse.json(
      { error: "Failed to save workout." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const parsed = await readJsonObject(req);
    if (!parsed.ok) return parsed.response;

    const id = parseInt(String(parsed.data.id), 10);
    if (isNaN(id) || id < 1) {
      return NextResponse.json({ error: "Valid workout ID is required." }, { status: 400 });
    }

    const { date, elevationGainM } = parsed.data;
    if (date !== undefined && !isValidIsoDate(String(date))) {
      return NextResponse.json(
        { error: "date must be a valid YYYY-MM-DD date." },
        { status: 400 }
      );
    }

    let safeElev: number | null | undefined;
    if (elevationGainM !== undefined) {
      if (elevationGainM === null) {
        safeElev = null;
      } else {
        const val = parseFiniteNumber(elevationGainM, { min: 0, max: 20000 });
        if (val === null) {
          return NextResponse.json(
            { error: "elevationGainM must be a valid number." },
            { status: 400 }
          );
        }
        safeElev = Math.round(val);
      }
    }

    const updated = await prisma.workoutLog.update({
      where: { id },
      data: {
        ...(date !== undefined ? { date: String(date) } : {}),
        ...(safeElev !== undefined ? { elevationGainM: safeElev } : {}),
      },
    });

    return NextResponse.json({ workoutLog: updated });
  } catch (err: unknown) {
    if (isPrismaNotFoundError(err)) {
      return NextResponse.json({ error: "Workout not found." }, { status: 404 });
    }
    console.error("Error updating workout:", err);
    return NextResponse.json(
      { error: "Failed to update workout." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const idParam = req.nextUrl.searchParams.get("id");
    if (!idParam) {
      return NextResponse.json(
        { error: "Missing 'id' parameter." },
        { status: 400 }
      );
    }

    const id = parseInt(idParam, 10);
    if (isNaN(id) || id < 1) {
      return NextResponse.json({ error: "Invalid 'id'." }, { status: 400 });
    }

    await prisma.workoutLog.delete({
      where: { id },
    });

    return NextResponse.json({ success: true, deletedId: id });
  } catch (err: unknown) {
    if (isPrismaNotFoundError(err)) {
      return NextResponse.json({ error: "Workout not found." }, { status: 404 });
    }
    console.error("Error deleting workout:", err);
    return NextResponse.json(
      { error: "Failed to delete workout." },
      { status: 500 }
    );
  }
}
