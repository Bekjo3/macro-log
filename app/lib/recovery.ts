import { prisma } from "@/app/lib/prisma";
import { getLocalIsoDate, getLocalNoonTimestampMs } from "@/app/lib/date";

export const TRACKED_MUSCLES = [
  "chest",
  "lats",
  "middle_back",
  "shoulders",
  "biceps",
  "triceps",
  "forearms",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
  "core",
] as const;

export type TrackedMuscle = (typeof TRACKED_MUSCLES)[number];

export interface SubHeadSpec {
  key: string;
  label: string;
}

export const SUB_HEAD_GROUPS: Partial<Record<TrackedMuscle, SubHeadSpec[]>> = {
  shoulders: [
    { key: "front_delts", label: "Front Delts" },
    { key: "lateral_delts", label: "Side / Lateral Delts" },
    { key: "rear_delts", label: "Rear Delts" },
  ],
  chest: [
    { key: "upper_chest", label: "Upper Chest" },
    { key: "mid_chest", label: "Mid Chest" },
    { key: "lower_chest", label: "Lower Chest" },
  ],
  lats: [
    { key: "lats_width", label: "Lats" },
  ],
  middle_back: [
    { key: "mid_back_thickness", label: "Mid Back / Rhomboids" },
    { key: "upper_traps", label: "Upper Traps" },
    { key: "lower_back", label: "Lower Back" },
  ],
  triceps: [
    { key: "triceps_long_head", label: "Long Head" },
    { key: "triceps_lateral_head", label: "Lateral & Medial Heads" },
  ],
  biceps: [
    { key: "biceps_short_long", label: "Long / Short Head" },
    { key: "biceps_brachialis_peak", label: "Brachialis / Peak" },
  ],
  core: [
    { key: "abs", label: "Abs" },
    { key: "obliques", label: "Obliques" },
  ],
};

export interface SubHeadRecoveryState {
  key: string;
  label: string;
  recoveryPct: number;
  status: "fresh" | "recovering" | "fatigued";
  recentSets: number;
}

export interface MuscleCoverageGap {
  muscle: TrackedMuscle;
  muscleLabel: string;
  hitHeads: string[];
  missedHeads: string[];
  note: string;
}

export interface MuscleFatigueSource {
  workoutId: number;
  workoutType: string;
  date: string;
  detail: string;
  hoursAgo: number;
  fatigueContribution: number;
}

export interface MuscleRecoveryState {
  muscle: TrackedMuscle;
  label: string;
  recoveryPct: number;
  status: "fresh" | "recovering" | "fatigued";
  lastTrainedHoursAgo: number | null;
  sources: MuscleFatigueSource[];
  subHeads: SubHeadRecoveryState[];
}

export const MUSCLE_LABELS: Record<TrackedMuscle, string> = {
  chest: "Chest",
  lats: "Lats",
  middle_back: "Back / Traps",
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

const SPORT_FATIGUE_WEIGHTS: Array<{
  pattern: RegExp;
  weights: Partial<Record<TrackedMuscle, number>>;
}> = [
  {
    pattern: /soccer|football|futsal/i,
    weights: { quads: 1.0, hamstrings: 0.85, calves: 0.9, glutes: 0.65, core: 0.45 },
  },
  {
    pattern: /tennis|squash|badminton|pickleball|padel/i,
    weights: { shoulders: 0.85, forearms: 0.75, triceps: 0.55, core: 0.6, quads: 0.6 },
  },
  {
    pattern: /swim/i,
    weights: { lats: 1.0, shoulders: 0.95, chest: 0.5, triceps: 0.55, core: 0.65 },
  },
  {
    pattern: /run|jog|marathon|sprint|track|trail/i,
    weights: { quads: 0.95, hamstrings: 0.8, calves: 1.0, glutes: 0.65, core: 0.4 },
  },
  {
    pattern: /cycl|bike|spin|rowing|hiit/i,
    weights: { quads: 0.95, hamstrings: 0.7, glutes: 0.75, calves: 0.55, core: 0.45 },
  },
];

function normalizeMuscleKey(raw: string): TrackedMuscle | null {
  const clean = raw.trim().toLowerCase();
  if ((TRACKED_MUSCLES as readonly string[]).includes(clean)) {
    return clean as TrackedMuscle;
  }
  if (clean.includes("trap") || clean.includes("back")) return "middle_back";
  if (clean.includes("lat")) return "lats";
  if (clean.includes("shoulder") || clean.includes("delt")) return "shoulders";
  if (clean.includes("quad") || clean.includes("adductor") || clean.includes("leg")) return "quads";
  if (clean.includes("ham")) return "hamstrings";
  if (clean.includes("glute") || clean.includes("abductor")) return "glutes";
  if (clean.includes("calf") || clean.includes("calves")) return "calves";
  if (clean.includes("abs") || clean.includes("core") || clean.includes("oblique") || clean.includes("abdominal")) return "core";
  if (clean.includes("chest") || clean.includes("pec")) return "chest";
  if (clean.includes("bicep")) return "biceps";
  if (clean.includes("tricep")) return "triceps";
  if (clean.includes("forearm")) return "forearms";
  return null;
}

function getWorkoutTimestampMs(
  dateStr: string,
  createdAt: Date,
  performedAt?: Date | null
): number {
  if (performedAt && !isNaN(performedAt.getTime())) {
    return performedAt.getTime();
  }
  // If logged/synced on the same local day it occurred, createdAt has the true time-of-day.
  if (getLocalIsoDate(createdAt) === dateStr) {
    return createdAt.getTime();
  }
  return getLocalNoonTimestampMs(dateStr);
}

/**
 * Computes deterministic muscle recovery (0% to 100%) using time-decay math:
 * Recovery % = 100 - sum(FatigueLoad * e^(-deltaT / tau)) where tau = 24 hours.
 * Also computes granular sub-head coverage (e.g. front vs lateral vs rear delts)
 * and identifies missed sub-muscles for coaching follow-up.
 */
export async function calculateMuscleRecovery(referenceDate?: Date) {
  const now = referenceDate || new Date();
  const nowMs = now.getTime();
  const tauHours = 24;

  const cutoffDate = getLocalIsoDate(
    new Date(nowMs - 10 * 24 * 60 * 60 * 1000)
  );
  const sevenDaysAgoDate = getLocalIsoDate(
    new Date(nowMs - 7 * 24 * 60 * 60 * 1000)
  );

  const workouts = await prisma.workoutLog.findMany({
    where: { date: { gte: cutoffDate } },
    include: {
      sets: {
        include: { exercise: true },
      },
    },
    orderBy: [{ date: "desc" }, { id: "desc" }],
  });

  const muscleAccumulator: Record<
    TrackedMuscle,
    { totalFatigue: number; minHoursAgo: number | null; sources: MuscleFatigueSource[] }
  > = {
    chest: { totalFatigue: 0, minHoursAgo: null, sources: [] },
    lats: { totalFatigue: 0, minHoursAgo: null, sources: [] },
    middle_back: { totalFatigue: 0, minHoursAgo: null, sources: [] },
    shoulders: { totalFatigue: 0, minHoursAgo: null, sources: [] },
    biceps: { totalFatigue: 0, minHoursAgo: null, sources: [] },
    triceps: { totalFatigue: 0, minHoursAgo: null, sources: [] },
    forearms: { totalFatigue: 0, minHoursAgo: null, sources: [] },
    quads: { totalFatigue: 0, minHoursAgo: null, sources: [] },
    hamstrings: { totalFatigue: 0, minHoursAgo: null, sources: [] },
    glutes: { totalFatigue: 0, minHoursAgo: null, sources: [] },
    calves: { totalFatigue: 0, minHoursAgo: null, sources: [] },
    core: { totalFatigue: 0, minHoursAgo: null, sources: [] },
  };

  const subHeadAccumulator: Record<string, { fatigue: number; recentSets: number }> =
    {};

  for (const w of workouts) {
    const workoutMs = getWorkoutTimestampMs(w.date, w.createdAt, w.performedAt);
    const hoursAgo = Math.max(0.5, (nowMs - workoutMs) / (1000 * 60 * 60));
    const decayFactor = Math.exp(-hoursAgo / tauHours);
    const isWithin7d = w.date >= sevenDaysAgoDate;

    const recordFatigue = (
      muscle: TrackedMuscle,
      baseLoad: number,
      detail: string,
      subRegionKey?: string | null,
      setsCount = 0
    ) => {
      const decayed = baseLoad * decayFactor;
      const bucket = muscleAccumulator[muscle];
      bucket.totalFatigue += decayed;
      bucket.minHoursAgo =
        bucket.minHoursAgo === null
          ? hoursAgo
          : Math.min(bucket.minHoursAgo, hoursAgo);
      if (decayed >= 1) {
        bucket.sources.push({
          workoutId: w.id,
          workoutType: w.workoutType,
          date: w.date,
          detail,
          hoursAgo: Math.round(hoursAgo),
          fatigueContribution: Math.round(decayed),
        });
      }

      if (subRegionKey) {
        if (!subHeadAccumulator[subRegionKey]) {
          subHeadAccumulator[subRegionKey] = { fatigue: 0, recentSets: 0 };
        }
        subHeadAccumulator[subRegionKey].fatigue += decayed;
        if (isWithin7d && setsCount > 0) {
          subHeadAccumulator[subRegionKey].recentSets += setsCount;
        }
      }
    };

    if (w.sets.length > 0) {
      for (const s of w.sets) {
        const primary = normalizeMuscleKey(s.exercise.targetMuscle);
        if (primary) {
          recordFatigue(
            primary,
            s.sets * 12,
            `${s.exercise.name} (${s.sets}x${s.reps ?? "—"})`,
            s.exercise.subRegion,
            s.sets
          );
        }
        if (s.exercise.secondaryMuscles) {
          for (const secRaw of s.exercise.secondaryMuscles.split(",")) {
            const sec = normalizeMuscleKey(secRaw);
            if (sec && sec !== primary) {
              // Secondary shoulder work from pressing hits front_delts specifically
              const secSub = sec === "shoulders" ? "front_delts" : null;
              recordFatigue(
                sec,
                s.sets * 4.5,
                `${s.exercise.name} (secondary)`,
                secSub,
                Math.round(s.sets * 0.5)
              );
            }
          }
        }
      }
      continue;
    }

    const sportRule = SPORT_FATIGUE_WEIGHTS.find((r) =>
      r.pattern.test(w.workoutType)
    );
    if (sportRule) {
      const equivalentUnits = Math.min(7, Math.max(1, w.durationMinutes / 15));
      for (const [mKey, weight] of Object.entries(sportRule.weights)) {
        const muscle = mKey as TrackedMuscle;
        if (weight) {
          recordFatigue(
            muscle,
            equivalentUnits * weight * 11,
            `${w.workoutType} (${w.durationMinutes} min)`
          );
        }
      }
      continue;
    }

    if (w.muscleGroups) {
      const parts = w.muscleGroups.split(/[,/]+/);
      for (const part of parts) {
        const muscle = normalizeMuscleKey(part);
        if (muscle) {
          recordFatigue(
            muscle,
            36,
            `${w.workoutType} (${w.durationMinutes} min)`
          );
        }
      }
    }
  }

  const muscles: Record<TrackedMuscle, MuscleRecoveryState> = {} as Record<
    TrackedMuscle,
    MuscleRecoveryState
  >;
  const coverageGaps: MuscleCoverageGap[] = [];

  for (const muscle of TRACKED_MUSCLES) {
    const acc = muscleAccumulator[muscle];
    const recoveryPct = Math.max(
      0,
      Math.min(100, Math.round(100 - acc.totalFatigue))
    );
    const status: "fresh" | "recovering" | "fatigued" =
      recoveryPct >= 80
        ? "fresh"
        : recoveryPct >= 50
        ? "recovering"
        : "fatigued";

    const specs = SUB_HEAD_GROUPS[muscle] || [];
    const subHeads: SubHeadRecoveryState[] = specs.map((spec) => {
      const sh = subHeadAccumulator[spec.key] || { fatigue: 0, recentSets: 0 };
      const shPct = Math.max(0, Math.min(100, Math.round(100 - sh.fatigue)));
      const shStatus: "fresh" | "recovering" | "fatigued" =
        shPct >= 80 ? "fresh" : shPct >= 50 ? "recovering" : "fatigued";
      return {
        key: spec.key,
        label: spec.label,
        recoveryPct: shPct,
        status: shStatus,
        recentSets: sh.recentSets,
      };
    });

    // If this group has multiple sub-heads and some were trained in the last 7 days while others got 0 sets
    if (subHeads.length >= 2) {
      const hitHeads = subHeads.filter((h) => h.recentSets > 0).map((h) => h.label);
      const missedHeads = subHeads.filter((h) => h.recentSets === 0).map((h) => h.label);
      if (hitHeads.length > 0 && missedHeads.length > 0) {
        coverageGaps.push({
          muscle,
          muscleLabel: MUSCLE_LABELS[muscle],
          hitHeads,
          missedHeads,
          note: `${MUSCLE_LABELS[muscle]} trained ${hitHeads.join(", ")}, but missed ${missedHeads.join(", ")} (0 sets in the last 7 days).`,
        });
      }
    }

    muscles[muscle] = {
      muscle,
      label: MUSCLE_LABELS[muscle],
      recoveryPct,
      status,
      lastTrainedHoursAgo:
        acc.minHoursAgo !== null ? Math.round(acc.minHoursAgo) : null,
      sources: acc.sources,
      subHeads,
    };
  }

  return {
    lastCalculated: now.toISOString(),
    muscles,
    coverageGaps,
    recentWorkoutsCount: workouts.length,
  };
}
