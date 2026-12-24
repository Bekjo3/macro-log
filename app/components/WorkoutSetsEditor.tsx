"use client";

import { useState, useEffect } from "react";
import { kgToLb, lbToKg } from "@/app/lib/units";

export interface WorkoutSetItem {
  id: number;
  sets: number;
  reps: number | null;
  weightKg: number | null;
  exercise: {
    id: number;
    name: string;
    targetMuscle: string;
    subRegion?: string | null;
    equipment: string | null;
    imageUrl?: string | null;
  };
}

interface CatalogExercise {
  id: number;
  name: string;
  targetMuscle: string;
  subRegion?: string | null;
  equipment: string | null;
  imageUrl?: string | null;
}

interface WorkoutSetsEditorProps {
  workoutId: number;
  sets: WorkoutSetItem[];
  onUpdated: () => void;
}

export default function WorkoutSetsEditor({
  workoutId,
  sets,
  onUpdated,
}: WorkoutSetsEditorProps) {
  const [quickText, setQuickText] = useState("");
  const [isParsingText, setIsParsingText] = useState(false);

  const [search, setSearch] = useState("");
  const [catalogResults, setCatalogResults] = useState<CatalogExercise[]>([]);
  const [selectedExerciseId, setSelectedExerciseId] = useState<number | null>(null);
  const [numSets, setNumSets] = useState(3);
  const [numReps, setNumReps] = useState(10);
  const [weightLb, setWeightLb] = useState("");
  const [isAddingSet, setIsAddingSet] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadCatalog() {
      try {
        const res = await fetch(
          `/api/exercises?search=${encodeURIComponent(search)}&limit=30`
        );
        if (res.ok && active) {
          const data = await res.json();
          const list: CatalogExercise[] = data.exercises || [];
          setCatalogResults(list);
          if (list.length > 0 && !list.some((e) => e.id === selectedExerciseId)) {
            setSelectedExerciseId(list[0].id);
          }
        }
      } catch (err) {
        console.error("Failed to load exercise catalog:", err);
      }
    }
    loadCatalog();
    return () => {
      active = false;
    };
  }, [search, selectedExerciseId]);

  async function handleQuickAttach(e: React.FormEvent) {
    e.preventDefault();
    if (!quickText.trim()) return;
    setIsParsingText(true);
    setError(null);

    try {
      const res = await fetch(`/api/workouts/${workoutId}/sets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: quickText.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to parse lifts.");
      }
      setQuickText("");
      onUpdated();
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setIsParsingText(false);
    }
  }

  async function handleAddCatalogSet(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedExerciseId) return;
    setIsAddingSet(true);
    setError(null);

    try {
      const res = await fetch(`/api/workouts/${workoutId}/sets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exerciseId: selectedExerciseId,
          sets: numSets,
          reps: numReps,
          weightKg: weightLb ? lbToKg(Number(weightLb)) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to attach set.");
      }
      setWeightLb("");
      onUpdated();
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setIsAddingSet(false);
    }
  }

  async function handleDeleteSet(setId: number) {
    try {
      const res = await fetch(`/api/workouts/${workoutId}/sets?setId=${setId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        onUpdated();
      }
    } catch (err) {
      console.error("Failed to delete set:", err);
    }
  }

  return (
    <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-3.5 text-xs">
      {error && (
        <p className="text-red-600 dark:text-red-400 font-medium">{error}</p>
      )}

      {/* Existing attached sets */}
      {sets.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider block">
            Attached exercises
          </span>
          <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800">
            {sets.map((s) => (
              <div
                key={s.id}
                className="py-1.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5">
                  {s.exercise.imageUrl && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={s.exercise.imageUrl}
                      alt={s.exercise.name}
                      className="w-8 h-8 rounded object-cover border border-zinc-200 dark:border-zinc-700 flex-shrink-0"
                    />
                  )}
                  <div>
                    <span className="font-medium text-zinc-900 dark:text-zinc-100">
                      {s.exercise.name}
                    </span>{" "}
                    <span className="text-zinc-500">
                      ({s.sets} &times; {s.reps ?? "—"}
                      {s.weightKg ? ` @ ${kgToLb(s.weightKg)} lb` : ""})
                    </span>
                    {s.exercise.subRegion && (
                      <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                        {s.exercise.subRegion.replace(/_/g, " ")}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => handleDeleteSet(s.id)}
                  className="text-red-600 hover:text-red-700"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick plain-text attach */}
      <form onSubmit={handleQuickAttach} className="space-y-1.5">
        <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400 block">
          Quick text attach (gym / machine lifts)
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
            placeholder="e.g. Bench press 3x8 60kg, seated cable row 4x10 45kg"
            className="flex-1 px-2.5 py-1.5 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isParsingText || !quickText.trim()}
            className="px-3 py-1.5 rounded bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 font-medium disabled:opacity-50"
          >
            {isParsingText ? "Adding..." : "Parse & attach"}
          </button>
        </div>
      </form>

      {/* Catalog picker */}
      <form onSubmit={handleAddCatalogSet} className="space-y-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-800">
        <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400 block">
          Or pick from Exercise Catalog
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter catalog (e.g. cable, bench, squat)..."
            className="sm:col-span-4 px-2.5 py-1.5 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
          />
          <select
            value={selectedExerciseId ?? ""}
            onChange={(e) => setSelectedExerciseId(Number(e.target.value))}
            className="sm:col-span-4 w-full min-w-0 max-w-full px-2 py-1.5 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
          >
            {catalogResults.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name} ({ex.targetMuscle})
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            value={numSets}
            onChange={(e) => setNumSets(Number(e.target.value) || 1)}
            placeholder="Sets"
            className="sm:col-span-1 px-2 py-1.5 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
            title="Sets"
          />
          <input
            type="number"
            min={1}
            value={numReps}
            onChange={(e) => setNumReps(Number(e.target.value) || 1)}
            placeholder="Reps"
            className="sm:col-span-1 px-2 py-1.5 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
            title="Reps"
          />
          <input
            type="number"
            step="0.5"
            min={0}
            value={weightLb}
            onChange={(e) => setWeightLb(e.target.value)}
            placeholder="lb"
            className="sm:col-span-1 px-2 py-1.5 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
            title="Weight (lb)"
          />
          <button
            type="submit"
            disabled={isAddingSet || !selectedExerciseId}
            className="sm:col-span-1 px-2 py-1.5 rounded bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 font-medium disabled:opacity-50"
          >
            +
          </button>
        </div>
        {(() => {
          const selected = catalogResults.find((e) => e.id === selectedExerciseId);
          if (!selected) return null;
          return (
            <div className="flex items-center gap-2.5 pt-1 text-[11px] text-zinc-500">
              {selected.imageUrl && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={selected.imageUrl}
                  alt={selected.name}
                  className="w-10 h-10 rounded object-cover border border-zinc-200 dark:border-zinc-700 flex-shrink-0"
                />
              )}
              <span>
                <strong className="text-zinc-800 dark:text-zinc-200">{selected.name}</strong> &bull;{" "}
                {selected.targetMuscle}
                {selected.subRegion ? ` (${selected.subRegion.replace(/_/g, " ")})` : ""}
                {selected.equipment ? ` • ${selected.equipment}` : ""}
              </span>
            </div>
          );
        })()}
      </form>
    </div>
  );
}
