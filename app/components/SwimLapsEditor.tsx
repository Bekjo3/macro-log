"use client";

import { useState } from "react";

export interface WorkoutLapItem {
  id: number;
  lapNumber: number;
  strokeType: string;
  durationSec: number;
  distanceM: number;
  strokeCount: number | null;
  userCorrected: boolean;
}

interface SwimLapsEditorProps {
  workoutId: number;
  laps: WorkoutLapItem[];
  correctionNote?: string | null;
  onUpdated: () => void;
}

const STROKE_OPTIONS = [
  "freestyle",
  "breaststroke",
  "backstroke",
  "butterfly",
  "mixed",
  "kickboard",
  "unknown",
];

export default function SwimLapsEditor({
  workoutId,
  laps,
  correctionNote,
  onUpdated,
}: SwimLapsEditorProps) {
  const [noteInput, setNoteInput] = useState(correctionNote || "");
  const [isSaving, setIsSaving] = useState(false);

  async function patchLaps(payload: Record<string, unknown>) {
    setIsSaving(true);
    try {
      const res = await fetch(`/api/workouts/${workoutId}/laps`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        onUpdated();
      }
    } catch (err) {
      console.error("Failed to update swim strokes:", err);
    } finally {
      setIsSaving(false);
    }
  }

  const strokeCounts: Record<string, number> = {};
  for (const lap of laps) {
    strokeCounts[lap.strokeType] = (strokeCounts[lap.strokeType] || 0) + 1;
  }

  return (
    <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
          Swim Laps ({laps.length}) &amp; Stroke Correction
        </span>
        <div className="flex flex-wrap gap-1.5">
          {["breaststroke", "freestyle", "backstroke", "butterfly"].map(
            (stroke) => (
              <button
                key={stroke}
                type="button"
                disabled={isSaving}
                onClick={() =>
                  patchLaps({
                    overrideStroke: stroke,
                    ...(noteInput.trim() ? { correctionNote: noteInput } : {}),
                  })
                }
                className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 capitalize text-[11px]"
              >
                Mark all {stroke}
              </button>
            )
          )}
        </div>
      </div>

      {Object.keys(strokeCounts).length > 0 && (
        <div className="flex flex-wrap gap-2 text-[11px] text-zinc-600 dark:text-zinc-400">
          {Object.entries(strokeCounts).map(([stroke, count]) => (
            <span
              key={stroke}
              className="px-2 py-0.5 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 capitalize"
            >
              {stroke}: {count} {count === 1 ? "lap" : "laps"}
            </span>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          patchLaps({ correctionNote: noteInput });
        }}
        className="flex flex-col sm:flex-row gap-2"
      >
        <input
          type="text"
          value={noteInput}
          onChange={(e) => setNoteInput(e.target.value)}
          placeholder="Coach note (e.g. Laps 39-40 were freestyle, took rest at 500m)"
          className="flex-1 px-2.5 py-1.5 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
        />
        <button
          type="submit"
          disabled={isSaving || !noteInput.trim()}
          className="px-3 py-1.5 rounded bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 font-medium disabled:opacity-50"
        >
          {isSaving ? "Saving..." : "Save note"}
        </button>
      </form>

      {laps.length > 0 && (
        <div className="max-h-48 overflow-y-auto divide-y divide-zinc-200/60 dark:divide-zinc-800">
          {laps.map((lap) => (
            <div
              key={lap.id}
              className="py-1.5 flex items-center justify-between gap-2 text-[11px] text-zinc-600 dark:text-zinc-400"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="shrink-0">Lap #{lap.lapNumber}</span>
                <select
                  aria-label={`Lap ${lap.lapNumber} stroke`}
                  disabled={isSaving}
                  value={lap.strokeType}
                  onChange={(e) =>
                    patchLaps({
                      laps: [{ id: lap.id, strokeType: e.target.value }],
                    })
                  }
                  className="px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 capitalize text-[11px]"
                >
                  {STROKE_OPTIONS.map((stroke) => (
                    <option key={stroke} value={stroke}>
                      {stroke}
                    </option>
                  ))}
                </select>
                {lap.userCorrected && (
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400">
                    corrected
                  </span>
                )}
              </div>
              <span className="font-mono shrink-0">
                {lap.distanceM}m in {lap.durationSec}s
                {lap.strokeCount ? ` • ${lap.strokeCount} strokes` : ""}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
