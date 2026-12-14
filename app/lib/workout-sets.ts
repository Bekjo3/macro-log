import { prisma } from "@/app/lib/prisma";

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
