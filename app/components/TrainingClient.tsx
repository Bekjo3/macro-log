"use client";

import { useState } from "react";
import Link from "next/link";
import SportCoachesPanel from "@/app/components/SportCoachesPanel";

interface ProfileData {
  id: number;
  weightKg: number;
  heightCm: number;
  targetWeightKg: number | null;
  trainingDirective: string | null;
  dailyCalorieTarget: number | null;
  dailyProteinTarget: number | null;
  tsomMode: boolean;
}

interface TrainingClientProps {
  initialProfile: ProfileData | null;
}

export default function TrainingClient({ initialProfile }: TrainingClientProps) {
  const [trainingDirective, setTrainingDirective] = useState(
    initialProfile?.trainingDirective || ""
  );
  const [currentWeight, setCurrentWeight] = useState(
    initialProfile?.weightKg && initialProfile.weightKg > 0
      ? initialProfile.weightKg
      : 0
  );
  const [heightCm, setHeightCm] = useState(
    initialProfile?.heightCm && initialProfile.heightCm > 0
      ? initialProfile.heightCm
      : 0
  );
  const [targetWeight, setTargetWeight] = useState(
    initialProfile?.targetWeightKg || 0
  );
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  async function handleSaveDirective() {
    setIsSaving(true);
    setSaveMessage(null);

    const calibratedCalories =
      currentWeight > 0
        ? Math.round(currentWeight * 33) + (targetWeight > currentWeight ? 300 : 0)
        : null;
    const calibratedProtein =
      currentWeight > 0 ? Math.round(currentWeight * 2.0) : null;

    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trainingDirective,
          weightKg: currentWeight > 0 ? currentWeight : 0,
          heightCm: heightCm > 0 ? heightCm : 0,
          targetWeightKg: targetWeight > 0 ? targetWeight : null,
          dailyCalorieTarget: calibratedCalories,
          dailyProteinTarget: calibratedProtein,
        }),
      });
      if (res.ok) {
        setSaveMessage("Training goal & daily targets saved.");
        setTimeout(() => setSaveMessage(null), 4000);
      }
    } catch (err) {
      console.error("Failed to save training goal:", err);
      setSaveMessage("Failed to save training goal.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-8 sm:space-y-10">
      <div className="border-b border-zinc-200 dark:border-zinc-800 pb-4 sm:pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Training Plan &amp; Sport Coaches
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Configure your primary physique directive, manage concurrent swimming &amp; running goals, and track multi-month progression.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/workouts"
            className="px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            Log workout
          </Link>
          <Link
            href="/recovery"
            className="px-3.5 py-2 rounded-lg bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950 text-xs font-medium hover:bg-zinc-800 dark:hover:bg-white"
          >
            Muscle recovery map
          </Link>
        </div>
      </div>

      {/* Main Training Directive & Biometrics */}
      <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 sm:p-6 bg-white dark:bg-zinc-900 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              Main training directive &amp; biometrics
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Describe what you are training for. Active workout burn is added automatically to your base calorie target.
            </p>
          </div>
          {saveMessage && (
            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
              {saveMessage}
            </span>
          )}
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
            What are you training for?
          </label>
          <textarea
            value={trainingDirective}
            onChange={(e) => setTrainingDirective(e.target.value)}
            rows={3}
            className="w-full p-3 text-xs sm:text-sm border border-zinc-200 dark:border-zinc-700 rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-zinc-400 resize-none font-sans"
            placeholder="e.g. Build lean muscle and strength while maintaining endurance..."
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-1">
          <div className="p-3 border border-zinc-200 dark:border-zinc-800 rounded-lg bg-zinc-50/70 dark:bg-zinc-950/50">
            <label className="text-[11px] text-zinc-500 block mb-1">Current Weight (kg)</label>
            <input
              type="number"
              value={currentWeight || ""}
              onChange={(e) => setCurrentWeight(Number(e.target.value) || 0)}
              placeholder="e.g. 70"
              className="w-full text-base font-bold bg-transparent text-zinc-950 dark:text-zinc-50 focus:outline-none"
            />
            <span className="text-[10px] text-zinc-400 mt-1 block">Used for protein &amp; calorie baselines</span>
          </div>

          <div className="p-3 border border-zinc-200 dark:border-zinc-800 rounded-lg bg-zinc-50/70 dark:bg-zinc-950/50">
            <label className="text-[11px] text-zinc-500 block mb-1">Height (cm)</label>
            <input
              type="number"
              value={heightCm || ""}
              onChange={(e) => setHeightCm(Number(e.target.value) || 0)}
              placeholder="e.g. 175"
              className="w-full text-base font-bold bg-transparent text-zinc-950 dark:text-zinc-50 focus:outline-none"
            />
            <span className="text-[10px] text-zinc-400 mt-1 block">Used for body stats</span>
          </div>

          <div className="p-3 border border-zinc-200 dark:border-zinc-800 rounded-lg bg-zinc-50/70 dark:bg-zinc-950/50">
            <label className="text-[11px] text-zinc-500 block mb-1">Target Weight (kg)</label>
            <input
              type="number"
              value={targetWeight || ""}
              onChange={(e) => setTargetWeight(Number(e.target.value) || 0)}
              placeholder="e.g. 75"
              className="w-full text-base font-bold bg-transparent text-zinc-950 dark:text-zinc-50 focus:outline-none"
            />
            <span className="text-[10px] text-zinc-400 mt-1 block">Surplus added if gaining</span>
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <button
            onClick={handleSaveDirective}
            disabled={isSaving}
            className="w-full sm:w-auto px-4 py-2 bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white text-xs sm:text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
          >
            {isSaving ? "Saving..." : "Save directive & recalibrate targets"}
          </button>
        </div>
      </div>

      {/* Multiple Goals + Swimming & Running Coaches */}
      <SportCoachesPanel />
    </div>
  );
}
