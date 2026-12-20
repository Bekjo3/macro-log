import { prisma } from "@/app/lib/prisma";
import { getLocalIsoDate } from "@/app/lib/date";

export async function computeSwimmingTrends() {
  const swims = await prisma.workoutLog.findMany({
    where: {
      OR: [
        { workoutType: { contains: "Swim" } },
        { workoutType: { contains: "swim" } },
        { laps: { some: {} } },
      ],
    },
    include: {
      laps: { orderBy: { lapNumber: "asc" } },
    },
    orderBy: [{ date: "desc" }, { id: "desc" }],
  });

  const now = Date.now();
  const thirtyDaysAgo = getLocalIsoDate(new Date(now - 30 * 86400000));
  const ninetyDaysAgo = getLocalIsoDate(new Date(now - 90 * 86400000));

  const strokeStats: Record<
    string,
    {
      laps: number;
      distanceM: number;
      durationSec: number;
      strokesTotal: number;
      lapsWithStrokeCount: number;
      bestPacePer100mSec: number | null;
      last30dDistanceM: number;
      last30dDurationSec: number;
    }
  > = {};

  let totalDistanceM = 0;
  let totalMinutes = 0;
  let sessionsLast90d = 0;

  for (const s of swims) {
    totalMinutes += s.durationMinutes;
    if (s.date >= ninetyDaysAgo) sessionsLast90d += 1;

    for (const lap of s.laps) {
      totalDistanceM += lap.distanceM;
      const stroke = lap.strokeType || "unknown";
      if (!strokeStats[stroke]) {
        strokeStats[stroke] = {
          laps: 0,
          distanceM: 0,
          durationSec: 0,
          strokesTotal: 0,
          lapsWithStrokeCount: 0,
          bestPacePer100mSec: null,
          last30dDistanceM: 0,
          last30dDurationSec: 0,
        };
      }
      const bucket = strokeStats[stroke];
      bucket.laps += 1;
      bucket.distanceM += lap.distanceM;
      bucket.durationSec += lap.durationSec;

      if (lap.strokeCount && lap.strokeCount > 0) {
        bucket.strokesTotal += lap.strokeCount;
        bucket.lapsWithStrokeCount += 1;
      }

      if (lap.distanceM > 0) {
        const pace100 = (lap.durationSec / lap.distanceM) * 100;
        if (
          bucket.bestPacePer100mSec === null ||
          pace100 < bucket.bestPacePer100mSec
        ) {
          bucket.bestPacePer100mSec = Math.round(pace100 * 10) / 10;
        }
      }

      if (s.date >= thirtyDaysAgo) {
        bucket.last30dDistanceM += lap.distanceM;
        bucket.last30dDurationSec += lap.durationSec;
      }
    }
  }

  const byStroke = Object.entries(strokeStats).map(([stroke, st]) => ({
    stroke,
    laps: st.laps,
    distanceM: Math.round(st.distanceM),
    avgPacePer100mSec:
      st.distanceM > 0
        ? Math.round((st.durationSec / st.distanceM) * 100 * 10) / 10
        : null,
    last30dPacePer100mSec:
      st.last30dDistanceM > 0
        ? Math.round((st.last30dDurationSec / st.last30dDistanceM) * 100 * 10) / 10
        : null,
    bestPacePer100mSec: st.bestPacePer100mSec,
    avgStrokesPerLap:
      st.lapsWithStrokeCount > 0
        ? Math.round((st.strokesTotal / st.lapsWithStrokeCount) * 10) / 10
        : null,
  }));

  const recentSessions = swims.slice(0, 5).map((s) => ({
    id: s.id,
    date: s.date,
    workoutType: s.workoutType,
    durationMinutes: s.durationMinutes,
    activeCalories: s.activeCalories,
    correctionNote: s.correctionNote,
    lapCount: s.laps.length,
    laps: s.laps.slice(0, 40).map((l) => ({
      lap: l.lapNumber,
      stroke: l.strokeType,
      distanceM: l.distanceM,
      durationSec: l.durationSec,
      strokeCount: l.strokeCount,
    })),
  }));

  return {
    totalSessions: swims.length,
    sessionsLast90d,
    totalDistanceM: Math.round(totalDistanceM),
    totalMinutes,
    byStroke,
    recentSessions,
  };
}

export async function computeRunningTrends() {
  const runs = await prisma.workoutLog.findMany({
    where: {
      OR: [
        { workoutType: { contains: "Run" } },
        { workoutType: { contains: "run" } },
        { splits: { some: {} } },
      ],
    },
    include: {
      splits: { orderBy: { splitNumber: "asc" } },
    },
    orderBy: [{ date: "desc" }, { id: "desc" }],
  });

  const now = Date.now();
  const thirtyDaysAgo = getLocalIsoDate(new Date(now - 30 * 86400000));

  let totalDistanceM = 0;
  let totalSplitSec = 0;
  let totalElevationM = 0;
  let last30dDistanceM = 0;
  let last30dSplitSec = 0;
  let bestPaceSecPerKm: number | null = null;

  for (const r of runs) {
    totalElevationM += r.elevationGainM || 0;
    for (const sp of r.splits) {
      totalDistanceM += sp.distanceM;
      totalSplitSec += sp.durationSec;
      if (r.date >= thirtyDaysAgo) {
        last30dDistanceM += sp.distanceM;
        last30dSplitSec += sp.durationSec;
      }
      if (sp.distanceM > 0) {
        const paceKm = (sp.durationSec / sp.distanceM) * 1000;
        if (bestPaceSecPerKm === null || paceKm < bestPaceSecPerKm) {
          bestPaceSecPerKm = Math.round(paceKm);
        }
      }
    }
  }

  const recentSessions = runs.slice(0, 5).map((r) => ({
    id: r.id,
    date: r.date,
    workoutType: r.workoutType,
    durationMinutes: r.durationMinutes,
    activeCalories: r.activeCalories,
    avgHeartRate: r.avgHeartRate,
    elevationGainM: r.elevationGainM,
    splits: r.splits.map((sp) => ({
      split: sp.splitNumber,
      distanceM: sp.distanceM,
      durationSec: sp.durationSec,
      avgHeartRate: sp.avgHeartRate,
    })),
  }));

  return {
    totalSessions: runs.length,
    totalDistanceKm: Math.round((totalDistanceM / 1000) * 100) / 100,
    last30dDistanceKm: Math.round((last30dDistanceM / 1000) * 100) / 100,
    totalElevationGainM: Math.round(totalElevationM),
    avgPaceSecPerKm:
      totalDistanceM > 0 ? Math.round((totalSplitSec / totalDistanceM) * 1000) : null,
    last30dPaceSecPerKm:
      last30dDistanceM > 0
        ? Math.round((last30dSplitSec / last30dDistanceM) * 1000)
        : null,
    bestPaceSecPerKm,
    recentSessions,
  };
}
