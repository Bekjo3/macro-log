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
  date: string;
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

  const today = new Date().toISOString().slice(0, 10);

  return rawList
    .filter((item) => item && (item.workoutType || item.name || item.activity))
    .map((item) => {
      const dateRaw = String(
        item.date || item.startDate || item.start || today
      ).slice(0, 10);
      const date = /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : today;

      const workoutType = String(
        item.workoutType || item.name || item.activity || "Workout"
      ).trim();

      const durationMinutes = Math.max(
        1,
        Math.round(
          Number(item.durationMinutes) ||
            (Number(item.duration_seconds || item.durationSec || item.duration) >
            240
              ? Number(item.duration_seconds || item.durationSec || item.duration) /
                60
              : Number(item.duration)) ||
            1
        )
      );

      const activeCalories = Math.max(
        0,
        Math.round(
          Number(
            item.activeCalories ??
              item.active_calories ??
              item.activeEnergyBurned ??
              0
          )
        )
      );
      const totalCalories = Math.max(
        activeCalories,
        Math.round(Number(item.totalCalories ?? item.total_calories ?? activeCalories))
      );

      const avgHeartRate =
        item.avgHeartRate || item.avg_heart_rate || item.heartRate
          ? Math.round(
              Number(item.avgHeartRate || item.avg_heart_rate || item.heartRate)
            )
          : null;

      const elevationGainM =
        item.elevationGainM !== undefined || item.elevationGain !== undefined
          ? Math.round(Number(item.elevationGainM ?? item.elevationGain))
          : null;

      const rawLaps = Array.isArray(item.laps) ? item.laps : [];
      const laps: NormalizedLapInput[] = rawLaps.map(
        (lap: Record<string, unknown>, idx: number) => ({
          lapNumber: Number(lap.lapNumber || idx + 1),
          strokeType: normalizeStrokeName(
            lap.strokeType || lap.stroke || lap.strokeStyle
          ),
          durationSec: Math.max(1, Number(lap.durationSec || lap.duration || 45)),
          distanceM: Math.max(1, Number(lap.distanceM || lap.distance || 25)),
          strokeCount:
            lap.strokeCount !== undefined && lap.strokeCount !== null
              ? Math.round(Number(lap.strokeCount))
              : null,
          restSec:
            lap.restSec !== undefined && lap.restSec !== null
              ? Number(lap.restSec)
              : null,
        })
      );

      const rawSplits = Array.isArray(item.splits) ? item.splits : [];
      const splits: NormalizedSplitInput[] = rawSplits.map(
        (split: Record<string, unknown>, idx: number) => ({
          splitNumber: Number(split.splitNumber || idx + 1),
          distanceM: Math.max(1, Number(split.distanceM || split.distance || 1000)),
          durationSec: Math.max(
            1,
            Number(split.durationSec || split.duration || 300)
          ),
          avgHeartRate:
            split.avgHeartRate !== undefined && split.avgHeartRate !== null
              ? Math.round(Number(split.avgHeartRate))
              : null,
          elevationGainM:
            split.elevationGainM !== undefined && split.elevationGainM !== null
              ? Number(split.elevationGainM)
              : null,
        })
      );

      return {
        date,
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
  const today = new Date().toISOString().slice(0, 10);

  for (const block of recentMatches) {
    const rawActivity =
      parseAttr(block.attrs, "workoutActivityType") || "Workout";
    const workoutType =
      HK_ACTIVITY_LABELS[rawActivity] ||
      rawActivity.replace(/^HKWorkoutActivityType/, "");

    const startDate = parseAttr(block.attrs, "startDate") || today;
    const dateMatch = startDate.match(/^(\d{4}-\d{2}-\d{2})/);
    const date = dateMatch ? dateMatch[1] : today;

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
      date,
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
