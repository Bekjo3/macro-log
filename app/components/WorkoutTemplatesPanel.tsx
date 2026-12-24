"use client";

import { useState, useMemo } from "react";
import { WORKOUT_TEMPLATES, type WorkoutTemplate } from "@/app/lib/workout-templates";

interface ExistingWorkoutOption {
  id: number;
  date: string;
  workoutType: string;
  durationMinutes: number;
}

interface EditableRow {
  exerciseName: string;
  focusLabel: string;
  enabled: boolean;
  sets: string;
  reps: string;
  weightKg: string;
}

interface WorkoutTemplatesPanelProps {
  defaultDate: string;
  workouts: ExistingWorkoutOption[];
  onLogged: (workoutId: number, message: string) => Promise<void> | void;
}

export default function WorkoutTemplatesPanel({
  defaultDate,
  workouts,
  onLogged,
}: WorkoutTemplatesPanelProps) {
  const [activeTemplateId, setActiveTemplateId] = useState<WorkoutTemplate["id"] | null>(
    null
  );
  const [rows, setRows] = useState<EditableRow[]>([]);
  const [targetDate, setTargetDate] = useState(defaultDate);
  const [targetWorkoutId, setTargetWorkoutId] = useState<string>("auto");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveDate = targetDate || defaultDate;

  const sameDayWorkouts = useMemo(
    () => workouts.filter((w) => w.date === effectiveDate),
    [workouts, effectiveDate]
  );

  function selectTemplate(template: WorkoutTemplate) {
    if (activeTemplateId === template.id) {
      setActiveTemplateId(null);
      setError(null);
      return;
    }
    setActiveTemplateId(template.id);
    setTargetDate(defaultDate);
    setTargetWorkoutId("auto");
    setError(null);
    setRows(
      template.exercises.map((ex) => ({
        exerciseName: ex.exerciseName,
        focusLabel: ex.focusLabel,
        enabled: true,
        sets: String(ex.sets),
        reps: String(ex.reps),
        weightKg: ex.defaultWeightKg != null ? String(ex.defaultWeightKg) : "",
      }))
    );
  }

  function updateRow(idx: number, patch: Partial<EditableRow>) {
    setRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const selected = rows.filter((r) => r.enabled);
    if (selected.length === 0) {
      setError("Check at least one exercise to log.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/workouts/apply-template", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: activeTemplateId,
          date: effectiveDate,
          workoutLogId: targetWorkoutId !== "auto" ? Number(targetWorkoutId) : null,
          items: selected.map((r) => ({
            exerciseName: r.exerciseName,
            sets: Number(r.sets) || 1,
            reps: r.reps.trim() ? Number(r.reps) : null,
            weightKg: r.weightKg.trim() ? Number(r.weightKg) : null,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to log template.");
      }

      const tplLabel =
        WORKOUT_TEMPLATES.find((t) => t.id === activeTemplateId)?.label ||
        "template";
      const count = Array.isArray(data.created) ? data.created.length : selected.length;
      setActiveTemplateId(null);
      await onLogged(
        data.workoutLog?.id,
        `Logged ${count} exercises from ${tplLabel} (${effectiveDate}).`
      );
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5 bg-white dark:bg-zinc-900 space-y-3">
      <div>
        <h2 className="text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100">
          Pre-filled split templates
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Pick a day, adjust sets/reps/weights, and log all checked exercises directly with zero AI calls.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {WORKOUT_TEMPLATES.map((tpl) => {
          const isOpen = activeTemplateId === tpl.id;
          return (
            <button
              key={tpl.id}
              type="button"
              onClick={() => selectTemplate(tpl)}
              className={`text-left px-3 py-2.5 rounded-lg border text-xs transition-colors min-w-0 ${
                isOpen
                  ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                  : "border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              }`}
            >
              <span className="font-semibold block">{tpl.label}</span>
              <span
                className={`block text-[11px] mt-0.5 ${
                  isOpen
                    ? "text-zinc-300 dark:text-zinc-700"
                    : "text-zinc-500 dark:text-zinc-400"
                }`}
              >
                {tpl.subtitle} • {tpl.exercises.length} exercises
              </span>
            </button>
          );
        })}
      </div>

      {activeTemplateId && (
        <form
          onSubmit={handleSubmit}
          className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
            <label className="flex items-center gap-2">
              <span className="text-zinc-500">Date</span>
              <input
                type="date"
                value={effectiveDate}
                onChange={(e) => {
                  setTargetDate(e.target.value);
                  setTargetWorkoutId("auto");
                }}
                className="font-mono px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200"
              />
            </label>

            <label className="flex items-center gap-2 min-w-0 sm:flex-1">
              <span className="text-zinc-500 shrink-0">Attach to</span>
              <select
                value={targetWorkoutId}
                onChange={(e) => setTargetWorkoutId(e.target.value)}
                className="min-w-0 flex-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200"
              >
                <option value="auto">
                  New / existing Quick Sets ({effectiveDate})
                </option>
                {sameDayWorkouts.map((w) => (
                  <option key={w.id} value={String(w.id)}>
                    {w.workoutType} ({w.durationMinutes} min)
                  </option>
                ))}
              </select>
            </label>
          </div>

          {error && (
            <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="space-y-2">
            {rows.map((row, idx) => (
              <div
                key={row.exerciseName}
                className={`p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex flex-col sm:flex-row sm:items-center gap-2 ${
                  row.enabled ? "" : "opacity-50"
                }`}
              >
                <label className="flex items-start gap-2 flex-1 min-w-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={row.enabled}
                    onChange={(e) => updateRow(idx, { enabled: e.target.checked })}
                    className="mt-0.5 shrink-0"
                  />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      {row.exerciseName}
                    </span>
                    <span className="block text-[11px] text-zinc-500">
                      {row.focusLabel}
                    </span>
                  </span>
                </label>

                <div className="grid grid-cols-3 gap-1.5 sm:w-56 shrink-0">
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={row.sets}
                    onChange={(e) => updateRow(idx, { sets: e.target.value })}
                    aria-label={`${row.exerciseName} sets`}
                    placeholder="Sets"
                    className="min-w-0 px-2 py-1 text-xs font-mono rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                  />
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={row.reps}
                    onChange={(e) => updateRow(idx, { reps: e.target.value })}
                    aria-label={`${row.exerciseName} reps`}
                    placeholder="Reps"
                    className="min-w-0 px-2 py-1 text-xs font-mono rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                  />
                  <input
                    type="number"
                    min={0}
                    max={2000}
                    step="0.5"
                    value={row.weightKg}
                    onChange={(e) => updateRow(idx, { weightKg: e.target.value })}
                    aria-label={`${row.exerciseName} weight in kg`}
                    placeholder="kg"
                    className="min-w-0 px-2 py-1 text-xs font-mono rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setActiveTemplateId(null)}
              className="px-3 py-1.5 text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 rounded-lg bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white text-xs font-medium disabled:opacity-50"
            >
              {isSubmitting ? "Logging..." : "Log selected exercises"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
