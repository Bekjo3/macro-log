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

export default function SwimLapsEditor({
  workoutId,
  laps,
  correctionNote,
  onUpdated,
}: SwimLapsEditorProps) {
  const [noteInput, setNoteInput] = useState(correctionNote || "");
  const [isSaving, setIsSaving] = useState(false);

  async function applyStrokeOverride(stroke?: string, customNote?: string) {
    setIsSaving(true);
    try {
      const res = await fetch(`/api/workouts/${workoutId}/laps`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(stroke ? { overrideStroke: stroke } : {}),
          ...(customNote !== undefined ? { correctionNote: customNote } : {}),
        }),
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
                  applyStrokeOverride(
                    stroke,
                    noteInput || `All laps corrected to ${stroke}`
                  )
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
          applyStrokeOverride(undefined, noteInput);
        }}
        className="flex flex-col sm:flex-row gap-2"
      >
        <input
          type="text"
          value={noteInput}
          onChange={(e) => setNoteInput(e.target.value)}
          placeholder="Correction note (e.g. Whole session was breaststroke, ignore mixed tags)"
          className="flex-1 px-2.5 py-1.5 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
        />
        <button
          type="submit"
          disabled={isSaving || !noteInput.trim()}
          className="px-3 py-1.5 rounded bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 font-medium disabled:opacity-50"
        >
          {isSaving ? "Saving..." : "Apply correction"}
        </button>
      </form>

      {laps.length > 0 && (
        <div className="max-h-36 overflow-y-auto divide-y divide-zinc-200/60 dark:divide-zinc-800">
          {laps.map((lap) => (
            <div
              key={lap.id}
              className="py-1 flex items-center justify-between text-[11px] text-zinc-600 dark:text-zinc-400"
            >
              <span>
                Lap #{lap.lapNumber} &bull;{" "}
                <strong className="capitalize text-zinc-900 dark:text-zinc-200">
                  {lap.strokeType}
                </strong>
                {lap.userCorrected && " (corrected)"}
              </span>
              <span className="font-mono">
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
