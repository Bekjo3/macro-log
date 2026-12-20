import { getLocalIsoDate } from "@/app/lib/date";

export interface NormalizedLapInput {
  lapNumber: number;
  strokeType: string;
  durationSec: number;
  distanceM: number;
  strokeCount?: number | null;
  restSec?: number | null;
}

export interface NormalizedSplitInput {
  splitNumber: number;
  distanceM: number;
  durationSec: number;
  avgHeartRate?: number | null;
  elevationGainM?: number | null;
}

export interface NormalizedHealthWorkout {
  externalId?: string | null;
  date: string;
  performedAt?: string | null;
  workoutType: string;
  activeCalories: number;
  totalCalories: number;
  durationMinutes: number;
  avgHeartRate: number | null;
  elevationGainM: number | null;
  rawSummary: string;
  laps: NormalizedLapInput[];
  splits: NormalizedSplitInput[];
}

const HK_STROKE_MAP: Record<string, string> = {
  "0": "unknown",
  "1": "freestyle",
  "2": "backstroke",
  "3": "breaststroke",
  "4": "butterfly",
  "5": "mixed",
  "6": "kickboard",
};

const HK_ACTIVITY_LABELS: Record<string, string> = {
  HKWorkoutActivityTypeSwimming: "Pool Swim",
  HKWorkoutActivityTypeRunning: "Outdoor Run",
  HKWorkoutActivityTypeTraditionalStrengthTraining: "Strength Training",
  HKWorkoutActivityTypeFunctionalStrengthTraining: "Functional Strength Training",
  HKWorkoutActivityTypeSoccer: "Soccer",
  HKWorkoutActivityTypeTennis: "Tennis",
  HKWorkoutActivityTypeCycling: "Cycling",
  HKWorkoutActivityTypeWalking: "Walk",
  HKWorkoutActivityTypeHighIntensityIntervalTraining: "HIIT",
};

function parseAttr(tagText: string, attrName: string): string | null {
  const regex = new RegExp(`${attrName}="([^"]*)"`, "i");
  const match = tagText.match(regex);
  return match ? match[1] : null;
}

function normalizeStrokeName(raw: unknown): string {
  const s = String(raw || "unknown").trim().toLowerCase();
  if (HK_STROKE_MAP[s]) return HK_STROKE_MAP[s];
  if (s.includes("breast")) return "breaststroke";
  if (s.includes("free") || s.includes("crawl")) return "freestyle";
  if (s.includes("back")) return "backstroke";
  if (s.includes("butter") || s.includes("fly")) return "butterfly";
  if (s.includes("kick")) return "kickboard";
  if (s.includes("mix")) return "mixed";
  return "unknown";
}

function toDistanceMeters(val: number, unit: string | null): number {
  const u = (unit || "m").toLowerCase();
  if (u === "km" || u === "kilometers") return val * 1000;
  if (u === "mi" || u === "miles") return val * 1609.34;
  if (u === "yd" || u === "yards") return val * 0.9144;
  return val;
}

function toSeconds(val: number, unit: string | null): number {
  const u = (unit || "s").toLowerCase();
  if (u.startsWith("min")) return val * 60;
  if (u.startsWith("hr") || u.startsWith("hour")) return val * 3600;
  return val;
}

function parseOptionalTimestamp(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || /^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const parsed = new Date(trimmed);
  return isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/**
 * Normalizes JSON webhook payloads from Apple Shortcuts or Health Auto Export.
 */
export function normalizeHealthJsonPayload(
  payload: unknown
): NormalizedHealthWorkout[] {
  const rawList: Array<Record<string, unknown>> = Array.isArray(payload)
    ? payload
    : typeof payload === "object" &&
      payload !== null &&
      Array.isArray((payload as Record<string, unknown>).workouts)
    ? ((payload as Record<string, unknown>).workouts as Array<Record<string, unknown>>)
    : typeof payload === "object" &&
      payload !== null &&
      typeof (payload as Record<string, unknown>).data === "object" &&
      (payload as Record<string, unknown>).data !== null &&
      Array.isArray(
        ((payload as Record<string, unknown>).data as Record<string, unknown>)
          .workouts
      )
    ? (((payload as Record<string, unknown>).data as Record<string, unknown>)
        .workouts as Array<Record<string, unknown>>)
    : typeof payload === "object" && payload !== null
    ? [payload as Record<string, unknown>]
    : [];

  const today = getLocalIsoDate();
  const safeNum = (v: unknown, fallback = 0): number => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };

  return rawList
    .filter((item) => item && (item.workoutType || item.name || item.activity))
    .slice(0, 50)
    .map((item) => {
      const dateRaw = String(
        item.date || item.startDate || item.start || today
      ).slice(0, 10);
      const date = /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : today;
      const performedAt = parseOptionalTimestamp(
        item.performedAt ?? item.endDate ?? item.startDate ?? item.start
      );

      const workoutType = String(
        item.workoutType || item.name || item.activity || "Workout"
      )
        .trim()
        .slice(0, 120);

      const rawSec = safeNum(
        item.duration_seconds ?? item.durationSec ?? item.duration,
        0
      );
      const rawMins = safeNum(item.durationMinutes, 0);
      const computedMins =
        rawMins > 0
          ? rawMins
          : rawSec > 240
          ? rawSec / 60
          : rawSec > 0
          ? rawSec
          : 1;
      const durationMinutes = Math.min(1440, Math.max(1, Math.round(computedMins)));

      const activeCalories = Math.min(
        20000,
        Math.max(
          0,
          Math.round(
            safeNum(
              item.activeCalories ??
                item.active_calories ??
                item.activeEnergyBurned,
              0
            )
          )
        )
      );
      const totalCalories = Math.min(
        25000,
        Math.max(
          activeCalories,
          Math.round(
            safeNum(item.totalCalories ?? item.total_calories, activeCalories)
          )
        )
      );

      const hrRaw = safeNum(
        item.avgHeartRate ?? item.avg_heart_rate ?? item.heartRate,
        0
      );
      const avgHeartRate =
        hrRaw >= 20 && hrRaw <= 260 ? Math.round(hrRaw) : null;

      const elevRaw = safeNum(item.elevationGainM ?? item.elevationGain, NaN);
      const elevationGainM =
        Number.isFinite(elevRaw) && elevRaw >= 0 && elevRaw <= 20000
          ? Math.round(elevRaw)
          : null;

      const rawLaps = Array.isArray(item.laps) ? item.laps.slice(0, 500) : [];
      const laps: NormalizedLapInput[] = rawLaps.map(
        (lap: Record<string, unknown>, idx: number) => {
          const sc = safeNum(lap.strokeCount, NaN);
          const rs = safeNum(lap.restSec, NaN);
          return {
            lapNumber: Math.max(1, Math.round(safeNum(lap.lapNumber, idx + 1))),
            strokeType: normalizeStrokeName(
              lap.strokeType || lap.stroke || lap.strokeStyle
            ),
            durationSec: Math.max(
              1,
              safeNum(lap.durationSec ?? lap.duration, 45)
            ),
            distanceM: Math.max(1, safeNum(lap.distanceM ?? lap.distance, 25)),
            strokeCount:
              Number.isFinite(sc) && sc >= 0 ? Math.round(sc) : null,
            restSec: Number.isFinite(rs) && rs >= 0 ? rs : null,
          };
        }
      );

      const rawSplits = Array.isArray(item.splits) ? item.splits.slice(0, 500) : [];
      const splits: NormalizedSplitInput[] = rawSplits.map(
        (split: Record<string, unknown>, idx: number) => {
          const splitHr = safeNum(split.avgHeartRate, NaN);
          const splitElev = safeNum(split.elevationGainM, NaN);
          return {
            splitNumber: Math.max(
              1,
              Math.round(safeNum(split.splitNumber, idx + 1))
            ),
            distanceM: Math.max(
              1,
              safeNum(split.distanceM ?? split.distance, 1000)
            ),
            durationSec: Math.max(
              1,
              safeNum(split.durationSec ?? split.duration, 300)
            ),
            avgHeartRate:
              Number.isFinite(splitHr) && splitHr >= 20 && splitHr <= 260
                ? Math.round(splitHr)
                : null,
            elevationGainM: Number.isFinite(splitElev) ? splitElev : null,
          };
        }
      );

      const rawExternalId = String(
        item.externalId ?? item.uuid ?? item.id ?? ""
      )
        .trim()
        .slice(0, 120);

      return {
        externalId: rawExternalId || null,
        date,
        performedAt,
        workoutType,
        activeCalories,
        totalCalories,
        durationMinutes,
        avgHeartRate,
        elevationGainM,
        rawSummary:
          String(item.rawSummary || "").trim() ||
          `Imported from Apple Health JSON (${workoutType})`,
        laps,
        splits,
      };
    });
}

/**
 * Extracts <Workout ...> blocks from Apple Health export.xml, including swim
 * <WorkoutEvent> lap strokes and running distance/elevation metadata.
 */
export function parseAppleHealthXml(
  xmlText: string,
  limit = 25
): NormalizedHealthWorkout[] {
  const workouts: NormalizedHealthWorkout[] = [];
  const workoutBlockRegex =
    /<Workout\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Workout>)/gi;

  const matches: Array<{ attrs: string; body: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = workoutBlockRegex.exec(xmlText)) !== null) {
    matches.push({ attrs: m[1] || "", body: m[2] || "" });
  }

  // Keep the most recent workouts up to limit
  const recentMatches = matches.slice(-limit).reverse();
  const today = getLocalIsoDate();

  for (const block of recentMatches) {
    const rawActivity =
      parseAttr(block.attrs, "workoutActivityType") || "Workout";
    const workoutType =
      HK_ACTIVITY_LABELS[rawActivity] ||
      rawActivity.replace(/^HKWorkoutActivityType/, "");

    const startDate = parseAttr(block.attrs, "startDate") || today;
    const endDate = parseAttr(block.attrs, "endDate") || startDate;
    const dateMatch = startDate.match(/^(\d{4}-\d{2}-\d{2})/);
    const date = dateMatch ? dateMatch[1] : today;
    const performedAt = parseOptionalTimestamp(endDate);

    const rawDuration = Number(parseAttr(block.attrs, "duration") || 0);
    const durationUnit = parseAttr(block.attrs, "durationUnit") || "min";
    const durationMinutes = Math.max(
      1,
      Math.round(toSeconds(rawDuration, durationUnit) / 60)
    );

    const activeCalories = Math.max(
      0,
      Math.round(Number(parseAttr(block.attrs, "totalEnergyBurned") || 0))
    );

    const rawDistance = Number(parseAttr(block.attrs, "totalDistance") || 0);
    const distanceUnit = parseAttr(block.attrs, "totalDistanceUnit") || "m";
    const totalDistanceM = toDistanceMeters(rawDistance, distanceUnit);

    // Extract elevation from MetadataEntry key="HKElevationAscended"
    let elevationGainM: number | null = null;
    const elevMatch = block.body.match(
      /<MetadataEntry\s+key="HKElevationAscended"\s+value="([^"]+)"/i
    );
    if (elevMatch) {
      const val = parseFloat(elevMatch[1]);
      if (!isNaN(val)) {
        elevationGainM = Math.round(
          elevMatch[1].includes("cm") ? val / 100 : val
        );
      }
    }

    // Extract lap pool length if present
    let poolLengthM = 25;
    const poolMatch = block.body.match(
      /<MetadataEntry\s+key="HKLapLength"\s+value="([^"]+)"/i
    );
    if (poolMatch) {
      const val = parseFloat(poolMatch[1]);
      if (!isNaN(val) && val > 0) {
        poolLengthM = poolMatch[1].includes("yd") ? val * 0.9144 : val;
      }
    }

    const laps: NormalizedLapInput[] = [];
    const splits: NormalizedSplitInput[] = [];

    if (/swim/i.test(rawActivity)) {
      const eventRegex =
        /<WorkoutEvent\b([^>]*?)(?:\/>|>([\s\S]*?)<\/WorkoutEvent>)/gi;
      let evMatch: RegExpExecArray | null;
      let lapIdx = 1;
      while ((evMatch = eventRegex.exec(block.body)) !== null) {
        const evAttrs = evMatch[1] || "";
        const evBody = evMatch[2] || "";
        const evType = parseAttr(evAttrs, "type") || "";
        if (!evType.includes("Lap") && !evType.includes("Segment")) continue;

        const dur = Number(parseAttr(evAttrs, "duration") || 0);
        const durUnit = parseAttr(evAttrs, "durationUnit") || "s";
        const durationSec = Math.max(1, toSeconds(dur, durUnit));

        const strokeMatch = evBody.match(
          /<MetadataEntry\s+key="HKSwimmingStrokeStyle"\s+value="([^"]+)"/i
        );
        const strokeType = normalizeStrokeName(
          strokeMatch ? strokeMatch[1] : "unknown"
        );

        laps.push({
          lapNumber: lapIdx++,
          strokeType,
          durationSec,
          distanceM: poolLengthM,
        });
      }
    } else if (/run/i.test(rawActivity) && totalDistanceM > 0) {
      const approxKmSplits = Math.max(1, Math.round(totalDistanceM / 1000));
      const perSplitDist = totalDistanceM / approxKmSplits;
      const perSplitSec = (durationMinutes * 60) / approxKmSplits;
      for (let i = 1; i <= approxKmSplits; i++) {
        splits.push({
          splitNumber: i,
          distanceM: Math.round(perSplitDist),
          durationSec: Math.round(perSplitSec),
          elevationGainM: elevationGainM
            ? Math.round((elevationGainM / approxKmSplits) * 10) / 10
            : null,
        });
      }
    }

    workouts.push({
      externalId: `xml:${startDate}:${rawActivity}:${Math.round(totalDistanceM)}`.slice(
        0,
        120
      ),
      date,
      performedAt,
      workoutType,
      activeCalories,
      totalCalories: activeCalories,
      durationMinutes,
      avgHeartRate: null,
      elevationGainM,
      rawSummary: `Imported from Apple Health export.xml (${workoutType}, ${Math.round(totalDistanceM)}m)`,
      laps,
      splits,
    });
  }

  return workouts;
}
