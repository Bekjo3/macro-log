import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { prisma } from "@/app/lib/prisma";
import { getGeminiModel } from "@/app/lib/gemini";
import {
  findBestCatalogExercise,
  syncWorkoutVolumeAndMuscles,
} from "@/app/lib/workout-sets";
import {
  isPrismaNotFoundError,
  parseFiniteNumber,
  readJsonObject,
} from "@/app/lib/api-utils";
import { requireApiSession } from "@/app/lib/auth";

const setsParseSchema = {
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          exerciseName: {
            type: Type.STRING,
            description: "The matched exercise name from the provided catalog list.",
          },
          sets: { type: Type.INTEGER },
          reps: { type: Type.INTEGER },
          weightKg: { type: Type.NUMBER },
        },
        required: ["exerciseName", "sets", "reps", "weightKg"],
      },
    },
  },
  required: ["items"],
};

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const { id } = await context.params;
    const workoutLogId = parseInt(id, 10);
    if (isNaN(workoutLogId)) {
      return NextResponse.json({ error: "Invalid workout ID." }, { status: 400 });
    }

    const sets = await prisma.workoutExerciseSet.findMany({
      where: { workoutLogId },
      include: { exercise: true },
      orderBy: { id: "asc" },
    });

    return NextResponse.json({ sets });
  } catch (err: unknown) {
    const error = err as Error;
    console.error("Error fetching workout sets:", error);
    return NextResponse.json(
      { error: error.message || "Failed to fetch workout sets." },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const { id } = await context.params;
    const workoutLogId = parseInt(id, 10);
    if (isNaN(workoutLogId)) {
      return NextResponse.json({ error: "Invalid workout ID." }, { status: 400 });
    }

    const workout = await prisma.workoutLog.findUnique({
      where: { id: workoutLogId },
    });
    if (!workout) {
      return NextResponse.json({ error: "Workout not found." }, { status: 404 });
    }

    const parsedBody = await readJsonObject(req);
    if (!parsedBody.ok) return parsedBody.response;
    const { exerciseId, sets, reps, weightKg, text } = parsedBody.data;

    if (text && String(text).trim()) {
      const cleanText = String(text).trim();
      const apiKey = process.env.GEMINI_API_KEY;

      let parsedItems: Array<{
        exerciseName: string;
        sets: number;
        reps: number;
        weightKg: number;
      }> = [];

      if (apiKey) {
        const catalog = await prisma.exercise.findMany({
          select: { name: true, targetMuscle: true, equipment: true },
          orderBy: { name: "asc" },
        });
        const ai = new GoogleGenAI({ apiKey });
        const prompt = `Extract all exercises, sets, reps, and weight (in kg; convert lbs to kg if lbs given) from this gym workout note:
"${cleanText}"

Match each exerciseName to the closest name from this catalog list:
${catalog.map((c) => c.name).join(", ")}`;

        const response = await ai.models.generateContent({
          model: getGeminiModel(),
          contents: [{ text: prompt }],
          config: {
            responseMimeType: "application/json",
            responseSchema: setsParseSchema,
          },
        });

        if (response.text) {
          const parsed = JSON.parse(response.text);
          parsedItems = parsed.items || [];
        }
      } else {
        // Lightweight regex fallback when Gemini key isn't set: "bench press 3x8 60kg"
        const parts = cleanText.split(/[,;\n]+/);
        for (const part of parts) {
          const match = part.match(
            /^(.+?)\s+(\d+)\s*[xX×]\s*(\d+)(?:\s*(?:@|at)?\s*(\d+(?:\.\d+)?)\s*(kg|lbs?)?)?/i
          );
          if (match) {
            const rawWeight = match[4] ? Number(match[4]) : 0;
            const isLb = match[5] && /lb/i.test(match[5]);
            parsedItems.push({
              exerciseName: match[1].trim(),
              sets: parseInt(match[2], 10),
              reps: parseInt(match[3], 10),
              weightKg: isLb ? Math.round(rawWeight * 0.453592 * 10) / 10 : rawWeight,
            });
          }
        }
      }

      if (parsedItems.length === 0) {
        return NextResponse.json(
          { error: "Could not identify exercises and sets from that text. Try e.g. 'Bench press 3x8 60kg, seated cable row 4x10 45kg'." },
          { status: 400 }
        );
      }

      const created = [];
      for (const item of parsedItems) {
        const matched = await findBestCatalogExercise(item.exerciseName);
        if (!matched) continue;
        const row = await prisma.workoutExerciseSet.create({
          data: {
            workoutLogId,
            exerciseId: matched.id,
            sets: Math.max(1, Math.round(item.sets || 1)),
            reps: item.reps ? Math.max(1, Math.round(item.reps)) : null,
            weightKg: item.weightKg >= 0 ? Number(item.weightKg) : null,
          },
          include: { exercise: true },
        });
        created.push(row);
      }

      if (created.length === 0) {
        return NextResponse.json(
          { error: "None of the described exercises matched the catalog." },
          { status: 400 }
        );
      }

      const updatedWorkout = await syncWorkoutVolumeAndMuscles(workoutLogId);
      return NextResponse.json(
        { created, workoutLog: updatedWorkout },
        { status: 201 }
      );
    }

    const exId = parseInt(String(exerciseId), 10);
    if (isNaN(exId)) {
      return NextResponse.json(
        { error: "Provide either 'exerciseId' or plain-text 'text'." },
        { status: 400 }
      );
    }

    const exercise = await prisma.exercise.findUnique({ where: { id: exId } });
    if (!exercise) {
      return NextResponse.json({ error: "Exercise not found." }, { status: 404 });
    }

    const safeSets = parseFiniteNumber(sets, { min: 1, max: 100 }) ?? 1;
    const safeReps = parseFiniteNumber(reps, { min: 1, max: 500 });
    const safeWeight = parseFiniteNumber(weightKg, { min: 0, max: 2000 });

    const row = await prisma.workoutExerciseSet.create({
      data: {
        workoutLogId,
        exerciseId: exId,
        sets: Math.round(safeSets),
        reps: safeReps !== null ? Math.round(safeReps) : null,
        weightKg: safeWeight,
      },
      include: { exercise: true },
    });

    const updatedWorkout = await syncWorkoutVolumeAndMuscles(workoutLogId);
    return NextResponse.json(
      { created: [row], workoutLog: updatedWorkout },
      { status: 201 }
    );
  } catch (err: unknown) {
    console.error("Error attaching sets:", err);
    return NextResponse.json(
      { error: "Failed to attach sets." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const workoutLogId = parseInt(id, 10);
    const setIdParam = req.nextUrl.searchParams.get("setId");
    const setId = setIdParam ? parseInt(setIdParam, 10) : NaN;

    if (isNaN(workoutLogId) || isNaN(setId)) {
      return NextResponse.json(
        { error: "Valid workout ID and setId are required." },
        { status: 400 }
      );
    }

    await prisma.workoutExerciseSet.delete({
      where: { id: setId, workoutLogId },
    });

    const updatedWorkout = await syncWorkoutVolumeAndMuscles(workoutLogId);
    return NextResponse.json({ success: true, workoutLog: updatedWorkout });
  } catch (err: unknown) {
    if (isPrismaNotFoundError(err)) {
      return NextResponse.json({ error: "Workout set not found." }, { status: 404 });
    }
    console.error("Error deleting set:", err);
    return NextResponse.json(
      { error: "Failed to delete set." },
      { status: 500 }
    );
  }
}
