import { GoogleGenAI, Type } from "@google/genai";
import { prisma } from "@/app/lib/prisma";
import { getGeminiModel } from "@/app/lib/gemini";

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

export interface ParsedSetItem {
  exerciseName: string;
  sets: number;
  reps: number;
  weightKg: number;
}

export interface ResolvedSetInput {
  exerciseId: number;
  sets: number;
  reps: number | null;
  weightKg: number | null;
}

const MUSCLE_LABEL_MAP: Record<string, string> = {
  chest: "Chest",
  lats: "Lats",
  middle_back: "Middle Back",
  shoulders: "Shoulders",
  biceps: "Biceps",
  triceps: "Triceps",
  forearms: "Forearms",
  quads: "Quads",
  hamstrings: "Hamstrings",
  glutes: "Glutes",
  calves: "Calves",
  core: "Core",
};

export interface ExerciseMatchInput {
  name: string;
  sets: number;
  reps?: number | null;
  weightKg?: number | null;
}

/**
 * Finds the best matching Exercise row from the catalog by exact, substring,
 * or overlapping token score.
 */
export async function findBestCatalogExercise(rawName: string) {
  const query = rawName.trim().toLowerCase();
  if (!query) return null;

  const allExercises = await prisma.exercise.findMany();
  const exact = allExercises.find((e) => e.name.toLowerCase() === query);
  if (exact) return exact;

  const substring = allExercises.find(
    (e) =>
      e.name.toLowerCase().includes(query) ||
      query.includes(e.name.toLowerCase())
  );
  if (substring) return substring;

  const queryTokens = query
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  let bestScore = 0;
  let bestExercise = null;
  for (const ex of allExercises) {
    const exLower = ex.name.toLowerCase();
    let score = 0;
    for (const token of queryTokens) {
      if (exLower.includes(token)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestExercise = ex;
    }
  }

  return bestScore > 0 ? bestExercise : null;
}

/**
 * Recomputes totalVolumeKg and muscleGroups on WorkoutLog from its attached sets.
 */
export async function syncWorkoutVolumeAndMuscles(workoutLogId: number) {
  const sets = await prisma.workoutExerciseSet.findMany({
    where: { workoutLogId },
    include: { exercise: true },
  });

  if (sets.length === 0) return null;

  let totalVolume = 0;
  const muscleSet = new Set<string>();

  for (const item of sets) {
    const reps = item.reps ?? 1;
    const weight = item.weightKg ?? 0;
    totalVolume += item.sets * reps * weight;
    const label =
      MUSCLE_LABEL_MAP[item.exercise.targetMuscle] ||
      item.exercise.targetMuscle;
    muscleSet.add(label);
  }

  return prisma.workoutLog.update({
    where: { id: workoutLogId },
    data: {
      ...(totalVolume > 0 ? { totalVolumeKg: Math.round(totalVolume) } : {}),
      muscleGroups: Array.from(muscleSet).join(", "),
    },
  });
}

/**
 * Parses natural-language workout notes (e.g. "50 bicycle crunches, bench 3x8 60kg")
 * into structured set items via Gemini when configured, or regex fallback offline.
 */
export async function parseExerciseTextItems(
  cleanText: string
): Promise<ParsedSetItem[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
    const catalog = await prisma.exercise.findMany({
      select: { name: true },
      orderBy: { name: "asc" },
    });
    const ai = new GoogleGenAI({ apiKey });
    const prompt = `Extract all exercises, sets, reps, and weight (in kg; convert lbs to kg if lbs given) from this workout note:
"${cleanText}"

Rules:
- For single-effort bodyweight counts like "50 bicycle crunches" or "30 pushups", use sets: 1 and reps: 50 (or 30) with weightKg: 0.
- Match each exerciseName to the closest name from this catalog list:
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
      return Array.isArray(parsed.items) ? parsed.items : [];
    }
    return [];
  }

  const parsedItems: ParsedSetItem[] = [];
  const parts = cleanText.split(/[,;\n]+/);
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;

    // Pattern 1: "bench press 3x8 60kg"
    const setsRepsMatch = trimmed.match(
      /^(.+?)\s+(\d+)\s*[xX×]\s*(\d+)(?:\s*(?:@|at)?\s*(\d+(?:\.\d+)?)\s*(kg|lbs?)?)?/i
    );
    if (setsRepsMatch) {
      const rawWeight = setsRepsMatch[4] ? Number(setsRepsMatch[4]) : 0;
      const isLb = Boolean(setsRepsMatch[5] && /lb/i.test(setsRepsMatch[5]));
      parsedItems.push({
        exerciseName: setsRepsMatch[1].trim(),
        sets: parseInt(setsRepsMatch[2], 10),
        reps: parseInt(setsRepsMatch[3], 10),
        weightKg: isLb ? Math.round(rawWeight * 0.453592 * 10) / 10 : rawWeight,
      });
      continue;
    }

    // Pattern 2: "50 bicycle crunches" or "25 pushups"
    const leadingCountMatch = trimmed.match(/^(\d+)\s+(.+)$/);
    if (leadingCountMatch) {
      parsedItems.push({
        exerciseName: leadingCountMatch[2].trim(),
        sets: 1,
        reps: parseInt(leadingCountMatch[1], 10),
        weightKg: 0,
      });
    }
  }
  return parsedItems;
}

/**
 * Resolves parsed exercise items against the catalog before inserting DB rows.
 */
export async function resolveMatchedSets(
  items: ParsedSetItem[]
): Promise<ResolvedSetInput[]> {
  const resolved: ResolvedSetInput[] = [];
  for (const item of items) {
    const matched = await findBestCatalogExercise(item.exerciseName);
    if (!matched) continue;
    resolved.push({
      exerciseId: matched.id,
      sets: Math.max(1, Math.round(item.sets || 1)),
      reps: item.reps ? Math.max(1, Math.round(item.reps)) : null,
      weightKg: item.weightKg >= 0 ? Number(item.weightKg) : null,
    });
  }
  return resolved;
}

/**
 * Inserts resolved WorkoutExerciseSet rows and updates workout volume/muscles.
 */
export async function insertSetsAndSync(
  workoutLogId: number,
  resolvedItems: ResolvedSetInput[]
) {
  const created = [];
  for (const item of resolvedItems) {
    const row = await prisma.workoutExerciseSet.create({
      data: {
        workoutLogId,
        exerciseId: item.exerciseId,
        sets: item.sets,
        reps: item.reps,
        weightKg: item.weightKg,
      },
      include: { exercise: true },
    });
    created.push(row);
  }
  const workoutLog = await syncWorkoutVolumeAndMuscles(workoutLogId);
  return { created, workoutLog };
}
