"use client";

import { useState, useEffect } from "react";
import Model, { IExerciseData, IMuscleStats, Muscle } from "react-body-highlighter";
import type {
  MuscleCoverageGap,
  MuscleRecoveryState,
  TrackedMuscle,
} from "@/app/lib/recovery";

interface RecoveryApiResponse {
  lastCalculated: string;
  muscles: Record<TrackedMuscle, MuscleRecoveryState>;
  coverageGaps: MuscleCoverageGap[];
  recentWorkoutsCount: number;
}

interface CatalogExercise {
  id: number;
  name: string;
  targetMuscle: string;
  subRegion: string | null;
  secondaryMuscles: string | null;
  category: string;
  equipment: string | null;
  level: string | null;
  imageUrl: string | null;
  secondaryImageUrl: string | null;
  instructions: string | null;
}

interface SessionGradeResult {
  sessionGrade: string;
  analysis: string;
  subMuscleGapNotes?: string[];
  recommendedTomorrow: {
    focus: string;
    targetMuscles: string[];
    avoidMuscles: string[];
    suggestedExercises: string[];
  };
}

const MUSCLE_TO_SLUGS: Record<TrackedMuscle, Muscle[]> = {
  chest: ["chest"],
  lats: ["upper-back"],
  middle_back: ["trapezius", "lower-back"],
  shoulders: [], // Handled granularly via front_delts and rear_delts sub-heads below
  biceps: ["biceps"],
  triceps: ["triceps"],
  forearms: ["forearm"],
  quads: ["quadriceps"],
  hamstrings: ["hamstring"],
  glutes: ["gluteal"],
  calves: ["calves", "left-soleus", "right-soleus"],
  core: ["abs", "obliques"],
};

const SLUG_TO_MUSCLE: Partial<Record<Muscle, TrackedMuscle>> = {
  "front-deltoids": "shoulders",
  "back-deltoids": "shoulders",
};
for (const [tracked, slugs] of Object.entries(MUSCLE_TO_SLUGS)) {
  for (const slug of slugs) {
    SLUG_TO_MUSCLE[slug] = tracked as TrackedMuscle;
  }
}

type RecoveryStatus = "fresh" | "recovering" | "fatigued";

const RECOVERY_COLORS: Record<
  RecoveryStatus,
  { hex: string; softBg: string; frequency: number; label: string }
> = {
  fresh: {
    hex: "#22c55e",
    softBg: "rgba(34, 197, 94, 0.14)",
    frequency: 1,
    label: "80-100% Ready",
  },
  recovering: {
    hex: "#eab308",
    softBg: "rgba(234, 179, 8, 0.14)",
    frequency: 2,
    label: "50-79% Recovering",
  },
  fatigued: {
    hex: "#ef4444",
    softBg: "rgba(239, 68, 68, 0.14)",
    frequency: 3,
    label: "0-49% Fatigued",
  },
};

const MODEL_HIGHLIGHT_COLORS = [
  RECOVERY_COLORS.fresh.hex,
  RECOVERY_COLORS.recovering.hex,
  RECOVERY_COLORS.fatigued.hex,
];

function getFrequencyForStatus(status: RecoveryStatus): number {
  return RECOVERY_COLORS[status].frequency;
}

export default function RecoveryClient() {
  const [recoveryData, setRecoveryData] = useState<RecoveryApiResponse | null>(null);
  const [selectedMuscle, setSelectedMuscle] = useState<TrackedMuscle>("shoulders");
  const [isLoading, setIsLoading] = useState(true);

  const [gradeResult, setGradeResult] = useState<SessionGradeResult | null>(null);
  const [isGrading, setIsGrading] = useState(false);

  const [exerciseSearch, setExerciseSearch] = useState("");
  const [muscleFilter, setMuscleFilter] = useState("");
  const [subRegionFilter, setSubRegionFilter] = useState("");
  const [equipmentFilter, setEquipmentFilter] = useState("");
  const [exercises, setExercises] = useState<CatalogExercise[]>([]);
  const [totalExercisesCount, setTotalExercisesCount] = useState(0);
  const [expandedExerciseId, setExpandedExerciseId] = useState<number | null>(null);
  const [showEndImg, setShowEndImg] = useState<Record<number, boolean>>({});

  useEffect(() => {
    async function loadRecovery() {
      setIsLoading(true);
      try {
        const res = await fetch("/api/recovery");
        if (res.ok) {
          const data: RecoveryApiResponse = await res.json();
          setRecoveryData(data);
        }
      } catch (err) {
        console.error("Failed to load recovery state:", err);
      } finally {
        setIsLoading(false);
      }
    }
    loadRecovery();
  }, []);

  useEffect(() => {
    let active = true;
    async function loadExercises() {
      try {
        const params = new URLSearchParams();
        if (exerciseSearch.trim()) params.set("search", exerciseSearch.trim());
        if (muscleFilter) params.set("muscle", muscleFilter);
        if (subRegionFilter) params.set("subRegion", subRegionFilter);
        if (equipmentFilter) params.set("equipment", equipmentFilter);
        params.set("limit", "60");

        const res = await fetch(`/api/exercises?${params.toString()}`);
        if (res.ok && active) {
          const data = await res.json();
          setExercises(data.exercises || []);
          setTotalExercisesCount(data.totalCount ?? data.exercises?.length ?? 0);
        }
      } catch (err) {
        console.error("Failed to fetch exercises:", err);
      }
    }
    loadExercises();
    return () => {
      active = false;
    };
  }, [exerciseSearch, muscleFilter, subRegionFilter, equipmentFilter]);

  async function handleGradeSession() {
    setIsGrading(true);
    try {
      const res = await fetch("/api/recovery/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        const data = await res.json();
        setGradeResult(data);
      }
    } catch (err) {
      console.error("Failed to grade session:", err);
    } finally {
      setIsGrading(false);
    }
  }

  function handleModelClick(stats: IMuscleStats) {
    const mapped = SLUG_TO_MUSCLE[stats.muscle];
    if (mapped) {
      setSelectedMuscle(mapped);
    }
  }

  const modelData: IExerciseData[] = [];
  if (recoveryData) {
    for (const m of Object.values(recoveryData.muscles) as MuscleRecoveryState[]) {
      if (m.muscle === "shoulders") {
        const frontHead = m.subHeads.find((h) => h.key === "front_delts");
        const rearHead = m.subHeads.find((h) => h.key === "rear_delts");
        modelData.push({
          name: `Front Delts: ${frontHead?.recoveryPct ?? m.recoveryPct}%`,
          muscles: ["front-deltoids"],
          frequency: getFrequencyForStatus(frontHead?.status ?? m.status),
        });
        modelData.push({
          name: `Rear Delts: ${rearHead?.recoveryPct ?? m.recoveryPct}%`,
          muscles: ["back-deltoids"],
          frequency: getFrequencyForStatus(rearHead?.status ?? m.status),
        });
      } else {
        const slugs = MUSCLE_TO_SLUGS[m.muscle];
        if (slugs.length > 0) {
          modelData.push({
            name: `${m.label}: ${m.recoveryPct}%`,
            muscles: slugs,
            frequency: getFrequencyForStatus(m.status),
          });
        }
      }
    }
  }

  const activeMuscle = recoveryData?.muscles[selectedMuscle] || null;
  const allMuscles = recoveryData
    ? (Object.values(recoveryData.muscles) as MuscleRecoveryState[])
    : [];

  return (
    <div className="space-y-8 sm:space-y-10">
      <div className="border-b border-zinc-200 dark:border-zinc-800 pb-4 sm:pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Strength &amp; Muscle Recovery
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Deterministic muscle recovery percentages, sub-head coverage gap tracking, and the Free Exercise DB catalog.
          </p>
        </div>

        <button
          onClick={handleGradeSession}
          disabled={isGrading}
          className="self-start sm:self-auto px-4 py-2 rounded-lg bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white text-xs sm:text-sm font-medium disabled:opacity-50"
        >
          {isGrading ? "Evaluating..." : "Grade today & plan tomorrow"}
        </button>
      </div>

      {/* Sub-Muscle Head Coverage Gaps Banner */}
      {recoveryData && recoveryData.coverageGaps.length > 0 && (
        <div className="border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 rounded-xl p-4 space-y-2 text-xs">
          <div className="font-semibold text-amber-950 dark:text-amber-200">
            Sub-muscle coverage gaps (last 7 days)
          </div>
          <ul className="space-y-1 text-amber-900 dark:text-amber-300">
            {recoveryData.coverageGaps.map((gap) => (
              <li key={gap.muscle}>
                &bull; <strong>{gap.muscleLabel}:</strong> Hit {gap.hitHeads.join(", ")}, but missed{" "}
                <strong>{gap.missedHeads.join(", ")}</strong> (0 sets). Cover those heads next session.
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* AI Session Grader Card */}
      {gradeResult && (
        <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 bg-white dark:bg-zinc-900 space-y-4">
          <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-800 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                Session Grade &amp; Tomorrow&apos;s Recommendation
              </h2>
              <p className="text-xs text-zinc-500">
                Accounts for recovered muscles and missed sub-muscle heads
              </p>
            </div>
            <span className="text-xl font-bold px-3 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50">
              {gradeResult.sessionGrade}
            </span>
          </div>

          <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
            {gradeResult.analysis}
          </p>

          {gradeResult.subMuscleGapNotes && gradeResult.subMuscleGapNotes.length > 0 && (
            <div className="p-3 rounded-lg bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 text-xs space-y-1">
              <span className="font-semibold text-amber-950 dark:text-amber-200 block">
                Sub-muscle heads to cover next:
              </span>
              {gradeResult.subMuscleGapNotes.map((note, idx) => (
                <p key={idx} className="text-amber-900 dark:text-amber-300">
                  &bull; {note}
                </p>
              ))}
            </div>
          )}

          <div className="p-4 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-100 dark:border-zinc-800 space-y-2.5 text-xs">
            <div className="font-semibold text-zinc-950 dark:text-zinc-100">
              Tomorrow&apos;s focus: {gradeResult.recommendedTomorrow.focus}
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                Target (80%+): {gradeResult.recommendedTomorrow.targetMuscles.join(", ") || "None"}
              </span>
              {gradeResult.recommendedTomorrow.avoidMuscles.length > 0 && (
                <span className="text-red-600 dark:text-red-400">
                  &bull; Rest: {gradeResult.recommendedTomorrow.avoidMuscles.join(", ")}
                </span>
              )}
            </div>
            {gradeResult.recommendedTomorrow.suggestedExercises.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {gradeResult.recommendedTomorrow.suggestedExercises.map((name) => (
                  <span
                    key={name}
                    className="px-2 py-1 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200"
                  >
                    {name}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Visual Muscle Diagram + Muscle Details */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 bg-white dark:bg-zinc-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Visual muscle recovery map
            </h2>
            <div className="flex items-center gap-3 text-[11px] text-zinc-600 dark:text-zinc-400">
              {(["fresh", "recovering", "fatigued"] as RecoveryStatus[]).map((st) => (
                <span key={st} className="flex items-center gap-1">
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block"
                    style={{ backgroundColor: RECOVERY_COLORS[st].hex }}
                  />
                  {RECOVERY_COLORS[st].label}
                </span>
              ))}
            </div>
          </div>

          {isLoading ? (
            <div className="py-16 text-center text-xs text-zinc-500">
              Calculating muscle recovery...
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 items-center justify-items-center py-2">
              <div className="text-center space-y-1 w-full flex flex-col items-center">
                <span className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider">
                  Front
                </span>
                <Model
                  type="anterior"
                  data={modelData}
                  highlightedColors={MODEL_HIGHLIGHT_COLORS}
                  onClick={handleModelClick}
                  style={{ width: "100%", maxWidth: "200px" }}
                />
              </div>
              <div className="text-center space-y-1 w-full flex flex-col items-center">
                <span className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider">
                  Back
                </span>
                <Model
                  type="posterior"
                  data={modelData}
                  highlightedColors={MODEL_HIGHLIGHT_COLORS}
                  onClick={handleModelClick}
                  style={{ width: "100%", maxWidth: "200px" }}
                />
              </div>
            </div>
          )}

          <p className="text-[11px] text-zinc-500 text-center">
            Front and rear deltoids are tracked separately on the map. Tap any muscle to inspect sub-heads.
          </p>
        </div>

        {/* Muscle List & Selected Sub-Head Inspector */}
        <div className="lg:col-span-5 space-y-4">
          {activeMuscle && (
            <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 bg-white dark:bg-zinc-900 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[11px] text-zinc-500 block">Selected muscle group</span>
                  <h3 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                    {activeMuscle.label}
                  </h3>
                </div>
                <span
                  className="text-sm font-bold px-2.5 py-1 rounded-md"
                  style={{
                    color: RECOVERY_COLORS[activeMuscle.status].hex,
                    backgroundColor: RECOVERY_COLORS[activeMuscle.status].softBg,
                  }}
                >
                  {activeMuscle.recoveryPct}%
                </span>
              </div>

              <div className="text-xs text-zinc-600 dark:text-zinc-400">
                {activeMuscle.lastTrainedHoursAgo !== null
                  ? `Last trained ~${activeMuscle.lastTrainedHoursAgo} hours ago`
                  : "No recent fatigue recorded in the last 10 days"}
              </div>

              {/* Sub-muscle head breakdown */}
              {activeMuscle.subHeads.length > 0 && (
                <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-2">
                  <span className="text-[11px] font-medium text-zinc-500 block">
                    Sub-head breakdown (7-day sets &amp; readiness)
                  </span>
                  <div className="space-y-1.5">
                    {activeMuscle.subHeads.map((sh) => (
                      <button
                        key={sh.key}
                        onClick={() => {
                          setMuscleFilter("");
                          setSubRegionFilter(sh.key);
                        }}
                        className="w-full p-2 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-100 dark:border-zinc-800 flex items-center justify-between text-xs hover:border-zinc-300 dark:hover:border-zinc-700"
                      >
                        <div className="text-left">
                          <span className="font-medium text-zinc-900 dark:text-zinc-100">
                            {sh.label}
                          </span>
                          <span className="ml-2 text-[11px] text-zinc-500">
                            ({sh.recentSets} sets / 7d)
                          </span>
                        </div>
                        <span
                          className="font-mono font-semibold"
                          style={{ color: RECOVERY_COLORS[sh.status].hex }}
                        >
                          {sh.recoveryPct}%
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeMuscle.sources.length > 0 && (
                <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-1.5">
                  <span className="text-[11px] font-medium text-zinc-500 block">
                    Fatigue sources
                  </span>
                  {activeMuscle.sources.map((src, idx) => (
                    <div
                      key={`${src.workoutId}-${idx}`}
                      className="text-xs flex justify-between text-zinc-700 dark:text-zinc-300"
                    >
                      <span>{src.detail}</span>
                      <span className="text-zinc-500 font-mono">
                        -{src.fatigueContribution}% ({src.hoursAgo}h ago)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 bg-white dark:bg-zinc-900 space-y-3">
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 uppercase tracking-wider">
              All Muscle Groups
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {allMuscles.map((m) => (
                <button
                  key={m.muscle}
                  onClick={() => setSelectedMuscle(m.muscle)}
                  className={`p-2 rounded-lg border text-left text-xs flex items-center justify-between transition-colors ${
                    selectedMuscle === m.muscle
                      ? "border-zinc-900 bg-zinc-100 dark:border-zinc-200 dark:bg-zinc-800"
                      : "border-zinc-100 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700"
                  }`}
                >
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">
                    {m.label}
                  </span>
                  <span
                    className="font-mono font-semibold"
                    style={{ color: RECOVERY_COLORS[m.status].hex }}
                  >
                    {m.recoveryPct}%
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Visual Free Exercise DB Catalog */}
      <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 sm:p-6 bg-white dark:bg-zinc-900 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Free Exercise DB Catalog ({totalExercisesCount} matching, showing {exercises.length})
            </h2>
            <p className="text-xs text-zinc-500">
              Tap an image to swap start/finish form photos, or click Instructions for cues.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={exerciseSearch}
              onChange={(e) => setExerciseSearch(e.target.value)}
              placeholder="Search exercises..."
              className="px-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
            />
            <select
              value={muscleFilter}
              onChange={(e) => {
                setMuscleFilter(e.target.value);
                setSubRegionFilter("");
              }}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
            >
              <option value="">All muscles</option>
              <option value="chest">Chest</option>
              <option value="lats">Lats</option>
              <option value="middle_back">Middle Back</option>
              <option value="lower_back">Lower Back</option>
              <option value="shoulders">Shoulders</option>
              <option value="biceps">Biceps</option>
              <option value="triceps">Triceps</option>
              <option value="forearms">Forearms</option>
              <option value="quads">Quads</option>
              <option value="hamstrings">Hamstrings</option>
              <option value="glutes">Glutes</option>
              <option value="calves">Calves</option>
              <option value="core">Core</option>
            </select>
            <select
              value={subRegionFilter}
              onChange={(e) => setSubRegionFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
            >
              <option value="">All heads / regions</option>
              <option value="front_delts">Front Delts</option>
              <option value="lateral_delts">Side / Lateral Delts</option>
              <option value="rear_delts">Rear Delts</option>
              <option value="upper_chest">Upper Chest</option>
              <option value="mid_chest">Mid Chest</option>
              <option value="lower_chest">Lower Chest</option>
              <option value="lats_width">Lats</option>
              <option value="mid_back_thickness">Mid Back</option>
              <option value="triceps_long_head">Triceps Long Head</option>
              <option value="triceps_lateral_head">Triceps Lateral Head</option>
              <option value="biceps_short_long">Biceps Belly</option>
              <option value="biceps_brachialis_peak">Biceps Peak / Brachialis</option>
            </select>
            <select
              value={equipmentFilter}
              onChange={(e) => setEquipmentFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
            >
              <option value="">All equipment</option>
              <option value="barbell">Barbell</option>
              <option value="dumbbell">Dumbbell</option>
              <option value="cable">Cable</option>
              <option value="machine">Machine</option>
              <option value="bodyweight">Bodyweight</option>
              <option value="kettlebell">Kettlebell</option>
              <option value="bands">Bands</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[540px] overflow-y-auto pr-1">
          {exercises.map((ex) => {
            const activeSrc =
              showEndImg[ex.id] && ex.secondaryImageUrl
                ? ex.secondaryImageUrl
                : ex.imageUrl;
            const isExpanded = expandedExerciseId === ex.id;
            return (
              <div
                key={ex.id}
                className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/50 overflow-hidden flex flex-col justify-between text-xs"
              >
                {activeSrc && (
                  <button
                    type="button"
                    onClick={() =>
                      setShowEndImg((prev) => ({ ...prev, [ex.id]: !prev[ex.id] }))
                    }
                    className="relative w-full aspect-[16/10] bg-zinc-200 dark:bg-zinc-900 overflow-hidden group"
                    title="Click to toggle start / finish photo"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={activeSrc}
                      alt={ex.name}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                    {ex.secondaryImageUrl && (
                      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px]">
                        {showEndImg[ex.id] ? "2/2" : "1/2"}
                      </span>
                    )}
                  </button>
                )}

                <div className="p-3 space-y-1.5">
                  <div className="font-semibold text-zinc-950 dark:text-zinc-100">
                    {ex.name}
                  </div>
                  <div className="text-zinc-500 flex flex-wrap items-center gap-1.5">
                    <span className="capitalize">{ex.targetMuscle.replace(/_/g, " ")}</span>
                    {ex.subRegion && ex.subRegion !== ex.targetMuscle && (
                      <span className="px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-[10px]">
                        {ex.subRegion.replace(/_/g, " ")}
                      </span>
                    )}
                    {ex.equipment && <span>&bull; {ex.equipment}</span>}
                  </div>

                  {ex.instructions && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedExerciseId(isExpanded ? null : ex.id)
                        }
                        className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 underline"
                      >
                        {isExpanded ? "Hide instructions" : "Show instructions"}
                      </button>
                      {isExpanded && (
                        <ol className="mt-1.5 space-y-1 text-[11px] text-zinc-600 dark:text-zinc-400 list-decimal list-inside">
                          {ex.instructions.split("\n").map((step, i) => (
                            <li key={i}>{step}</li>
                          ))}
                        </ol>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
