import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { requireApiSession } from "@/app/lib/auth";
import { isValidIsoDate, readJsonObject } from "@/app/lib/api-utils";
import { getLocalIsoDate } from "@/app/lib/date";
import {
  insertSetsAndSync,
  parseExerciseTextItems,
  resolveMatchedSets,
} from "@/app/lib/workout-sets";

export async function POST(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;

  try {
    const parsedBody = await readJsonObject(req);
    if (!parsedBody.ok) return parsedBody.response;

    const { text, date } = parsedBody.data;
    const cleanText = String(text || "").trim().slice(0, 1000);
    if (!cleanText) {
      return NextResponse.json(
        { error: "Describe the exercises you did (e.g. '50 bicycle crunches, 3x15 lunges')." },
        { status: 400 }
      );
    }

    const parsedItems = await parseExerciseTextItems(cleanText);
    if (parsedItems.length === 0) {
      return NextResponse.json(
        {
          error:
            "Could not identify exercises and reps/sets. Try e.g. '50 bicycle crunches' or 'walking lunges 3x15'.",
        },
        { status: 400 }
      );
    }

    const resolved = await resolveMatchedSets(parsedItems);
    if (resolved.length === 0) {
      return NextResponse.json(
        { error: "None of the described exercises matched the catalog." },
        { status: 400 }
      );
    }

    const targetDate =
      typeof date === "string" && isValidIsoDate(date)
        ? date
        : getLocalIsoDate();

    const totalSets = resolved.reduce((sum, item) => sum + item.sets, 0);
    const addedMinutes = Math.max(2, Math.min(45, totalSets * 2));

    let targetWorkout = await prisma.workoutLog.findFirst({
      where: { date: targetDate, source: "quick_sets" },
      orderBy: { id: "desc" },
    });

    if (!targetWorkout) {
      targetWorkout = await prisma.workoutLog.create({
        data: {
          date: targetDate,
          workoutType: "Quick Sets",
          activeCalories: 0,
          totalCalories: 0,
          durationMinutes: addedMinutes,
          source: "quick_sets",
          rawSummary: `Logged without Watch: ${cleanText.slice(0, 500)}`,
        },
      });
    }

    const { created, workoutLog } = await insertSetsAndSync(
      targetWorkout.id,
      resolved
    );

    return NextResponse.json(
      { created, workoutLog },
      { status: 201 }
    );
  } catch (err: unknown) {
    console.error("Error logging quick sets:", err);
    return NextResponse.json(
      { error: "Failed to log quick sets." },
      { status: 500 }
    );
  }
}
