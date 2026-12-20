"use client";

import { useState, useEffect } from "react";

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

export default function ExerciseCatalogPanel() {
  const [exerciseSearch, setExerciseSearch] = useState("");
  const [muscleFilter, setMuscleFilter] = useState("");
  const [subRegionFilter, setSubRegionFilter] = useState("");
  const [equipmentFilter, setEquipmentFilter] = useState("");
  const [exercises, setExercises] = useState<CatalogExercise[]>([]);
  const [totalExercisesCount, setTotalExercisesCount] = useState(0);
  const [expandedExerciseId, setExpandedExerciseId] = useState<number | null>(null);
  const [showEndImg, setShowEndImg] = useState<Record<number, boolean>>({});

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialSub = params.get("subRegion");
    const initialMuscle = params.get("muscle");
    if (initialSub) setSubRegionFilter(initialSub);
    if (initialMuscle) setMuscleFilter(initialMuscle);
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

  return (
    <div
      id="exercise-catalog"
      className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 sm:p-6 bg-white dark:bg-zinc-900 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
            Exercise Catalog ({totalExercisesCount} matching, showing {exercises.length})
          </h2>
          <p className="text-xs text-zinc-500">
            Tap a photo to swap start/finish form positions, or open Instructions for cues.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          <input
            type="text"
            value={exerciseSearch}
            onChange={(e) => setExerciseSearch(e.target.value)}
            placeholder="Search exercises..."
            className="w-full sm:w-auto px-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
          />
          <select
            value={muscleFilter}
            onChange={(e) => {
              setMuscleFilter(e.target.value);
              setSubRegionFilter("");
            }}
            className="w-full sm:w-auto min-w-0 max-w-full px-2.5 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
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
            className="w-full sm:w-auto min-w-0 max-w-full px-2.5 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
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
            className="w-full sm:w-auto min-w-0 max-w-full px-2.5 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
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
  );
}
