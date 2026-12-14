import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import {
  findBestCatalogExercise,
  syncWorkoutVolumeAndMuscles,
} from "@/app/lib/workout-sets";

export async function GET() {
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
  try {
    const body = await req.json();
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
    } = body;

    if (!workoutType || activeCalories === undefined || durationMinutes === undefined) {
      return NextResponse.json(
        { error: "Missing required workout fields." },
        { status: 400 }
      );
    }

    const todayDate = new Date().toISOString().slice(0, 10);

    const workoutLog = await prisma.workoutLog.create({
      data: {
        date: date || todayDate,
        workoutType: String(workoutType),
        activeCalories: Math.max(0, Math.round(Number(activeCalories) || 0)),
        totalCalories: Math.max(
          0,
          Math.round(Number(totalCalories) || Number(activeCalories) || 0)
        ),
        durationMinutes: Math.max(1, Math.round(Number(durationMinutes) || 1)),
        avgHeartRate: avgHeartRate ? Math.round(Number(avgHeartRate)) : null,
        totalVolumeKg: totalVolumeKg ? Math.round(Number(totalVolumeKg)) : null,
        muscleGroups: muscleGroups ? String(muscleGroups).trim() : null,
        elevationGainM: elevationGainM ? Math.round(Number(elevationGainM)) : null,
        rawSummary: rawSummary || "Saved workout",
      },
    });

    if (Array.isArray(extractedExercises) && extractedExercises.length > 0) {
      for (const item of extractedExercises) {
        if (!item?.name) continue;
        const matched = await findBestCatalogExercise(String(item.name));
        if (!matched) continue;
        await prisma.workoutExerciseSet.create({
          data: {
            workoutLogId: workoutLog.id,
            exerciseId: matched.id,
            sets: Math.max(1, Math.round(Number(item.sets) || 1)),
            reps: item.reps ? Math.max(1, Math.round(Number(item.reps))) : null,
            weightKg:
              item.weightKg !== undefined && item.weightKg !== null
                ? Number(item.weightKg)
                : null,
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
    const error = err as Error;
    console.error("Error saving workout:", error);
    return NextResponse.json(
      { error: error.message || "Failed to save workout." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const id = parseInt(String(body.id), 10);
    if (isNaN(id)) {
      return NextResponse.json({ error: "Valid workout ID is required." }, { status: 400 });
    }

    const updated = await prisma.workoutLog.update({
      where: { id },
      data: {
        ...(body.date && /^\d{4}-\d{2}-\d{2}$/.test(String(body.date))
          ? { date: String(body.date) }
          : {}),
        ...(body.elevationGainM !== undefined
          ? {
              elevationGainM:
                body.elevationGainM !== null ? Math.round(Number(body.elevationGainM)) : null,
            }
          : {}),
      },
    });

    return NextResponse.json({ workoutLog: updated });
  } catch (err: unknown) {
    const error = err as Error;
    console.error("Error updating workout:", error);
    return NextResponse.json(
      { error: error.message || "Failed to update workout." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const idParam = req.nextUrl.searchParams.get("id");
    if (!idParam) {
      return NextResponse.json(
        { error: "Missing 'id' parameter." },
        { status: 400 }
      );
    }

    const id = parseInt(idParam, 10);
    if (isNaN(id)) {
      return NextResponse.json({ error: "Invalid 'id'." }, { status: 400 });
    }

    await prisma.workoutLog.delete({
      where: { id },
    });

    return NextResponse.json({ success: true, deletedId: id });
  } catch (err: unknown) {
    const error = err as Error;
    console.error("Error deleting workout:", error);
    return NextResponse.json(
      { error: error.message || "Failed to delete workout." },
      { status: 500 }
    );
  }
}
