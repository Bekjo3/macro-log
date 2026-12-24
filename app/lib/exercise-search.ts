const TOKEN_SYNONYMS: Record<string, string> = {
  tricep: "triceps",
  bicep: "biceps",
  crunches: "crunch",
  flyes: "fly",
  flies: "fly",
  flys: "fly",
  pushdowns: "pushdown",
  pulldowns: "pulldown",
  presses: "press",
  raises: "raise",
  curls: "curl",
  extensions: "extension",
  rows: "row",
  squats: "squat",
  lunges: "lunge",
  dips: "dip",
  calves: "calf",
  pecs: "chest",
  delts: "delt",
  abs: "ab",
  db: "dumbbell",
  bb: "barbell",
};

const STOP_WORDS = new Set(["with", "the", "and", "for", "from", "on", "of"]);

/**
 * Normalizes exercise queries and catalog names so hyphens, plurals,
 * and common gym shorthand ("low to high", "high to down", "tricep", "one hand")
 * resolve consistently across both search and AI set matching.
 */
export function normalizeExerciseText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\bhigh[\s-]+to[\s-]+(low|down)\b/g, "high to low")
    .replace(/\blow[\s-]+to[\s-]+(high|up)\b/g, "low to high")
    .replace(/\b(one|single)[\s-]+hand(ed)?\b/g, "one arm")
    .replace(/\bsingle[\s-]+arm\b/g, "one arm")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenizeExerciseText(raw: string): string[] {
  const normalized = normalizeExerciseText(raw);
  if (!normalized) return [];
  return normalized
    .split(" ")
    .map((t) => TOKEN_SYNONYMS[t] || t)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

export interface SearchableExercise {
  name: string;
  targetMuscle?: string | null;
  subRegion?: string | null;
  equipment?: string | null;
}

/**
 * Scores how well a catalog exercise matches a user search or parsed name.
 * Higher is better; 0 means no meaningful match.
 */
export function scoreExerciseMatch(
  queryRaw: string,
  ex: SearchableExercise
): number {
  const queryNorm = normalizeExerciseText(queryRaw);
  const nameNorm = normalizeExerciseText(ex.name);
  if (!queryNorm || !nameNorm) return 0;

  // Exact match
  if (nameNorm === queryNorm) return 1000;

  // Directional chest cable shortcuts (check high-to-low first because
  // "low cable crossover" is a substring of "high to low cable crossover")
  const wantsHighToLow =
    queryNorm.includes("high to low") ||
    (queryNorm.includes("lower chest") && queryNorm.includes("cable"));
  const wantsLowToHigh =
    !wantsHighToLow &&
    (queryNorm.includes("low to high") ||
      queryNorm.includes("low cable crossover") ||
      (queryNorm.includes("upper chest") && queryNorm.includes("cable")));

  if (wantsLowToHigh && nameNorm === "low to high cable fly") return 950;
  if (wantsLowToHigh && nameNorm === "low cable crossover") return 900;
  if (wantsLowToHigh && nameNorm === "cable crossover") return 0;

  if (wantsHighToLow && nameNorm === "high to low cable fly") return 950;
  if (wantsHighToLow && nameNorm === "cable crossover") return 900;
  if (wantsHighToLow && nameNorm === "low cable crossover") return 0;

  // Substring match (on normalized text)
  if (nameNorm.includes(queryNorm)) return 500 - (nameNorm.length - queryNorm.length) * 0.1;
  if (queryNorm.includes(nameNorm)) return 400 - (queryNorm.length - nameNorm.length) * 0.1;

  // Token overlap (including machine <-> leverage equivalence)
  const queryTokens = tokenizeExerciseText(queryRaw);
  if (queryTokens.length === 0) return 0;

  const haystack = [
    ...tokenizeExerciseText(ex.name),
    ...tokenizeExerciseText(ex.equipment || ""),
    ...tokenizeExerciseText(ex.subRegion || ""),
  ];
  const haystackSet = new Set(haystack);

  let matchedCount = 0;
  for (const token of queryTokens) {
    if (
      haystackSet.has(token) ||
      (token === "machine" && haystackSet.has("leverage")) ||
      (token === "leverage" && haystackSet.has("machine"))
    ) {
      matchedCount += 1;
    }
  }

  if (matchedCount === 0) return 0;
  // Prefer full query coverage, then shorter/tighter exercise titles
  const coverage = matchedCount / queryTokens.length;
  return matchedCount * 20 + coverage * 30 - ex.name.length * 0.05;
}
