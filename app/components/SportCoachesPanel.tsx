"use client";

import { useState, useEffect } from "react";

interface TrainingGoalItem {
  id: number;
  category: string;
  title: string;
  targetMetric: string | null;
  currentFocus: string | null;
  isActive: boolean;
}

interface SportGradeResult {
  sport: "swimming" | "running";
  evaluation: {
    coachGrade: string;
    trendSummary: string;
    readinessAssessment: string;
    nextSessionPlan: string;
    youtubeSearchQueries: string[];
  };
}

interface SportTrendsSummary {
  swimming: {
    totalSessions: number;
    sessionsLast90d: number;
    totalDistanceM: number;
    totalMinutes: number;
    byStroke: Array<{
      stroke: string;
      laps: number;
      distanceM: number;
      avgPacePer100mSec: number | null;
      avgStrokesPerLap: number | null;
    }>;
  };
  running: {
    totalSessions: number;
    totalDistanceKm: number;
    last30dDistanceKm: number;
    totalElevationGainM: number;
    avgPaceSecPerKm: number | null;
  };
}

function formatPace(sec: number | null): string {
  if (!sec || sec <= 0) return "0:00";
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return `${mins}:${rem < 10 ? "0" : ""}${rem}`;
}

export default function SportCoachesPanel() {
  const [goals, setGoals] = useState<TrainingGoalItem[]>([]);
  const [category, setCategory] = useState<"general" | "swimming" | "running">(
    "swimming"
  );
  const [title, setTitle] = useState("");
  const [targetMetric, setTargetMetric] = useState("");
  const [currentFocus, setCurrentFocus] = useState("");
  const [isSavingGoal, setIsSavingGoal] = useState(false);

  const [trends, setTrends] = useState<SportTrendsSummary | null>(null);
  const [swimEval, setSwimEval] = useState<SportGradeResult | null>(null);
  const [runEval, setRunEval] = useState<SportGradeResult | null>(null);
  const [gradingSport, setGradingSport] = useState<string | null>(null);

  useEffect(() => {
    loadGoals();
    loadTrends();
  }, []);

  async function loadGoals() {
    try {
      const res = await fetch("/api/goals");
      if (res.ok) {
        const data = await res.json();
        setGoals(data.goals || []);
      }
    } catch (err) {
      console.error("Failed to fetch goals:", err);
    }
  }

  async function loadTrends() {
    try {
      const res = await fetch("/api/sports/grade");
      if (res.ok) {
        const data = await res.json();
        setTrends(data);
      }
    } catch (err) {
      console.error("Failed to fetch sport trends:", err);
    }
  }

  async function handleAddGoal(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setIsSavingGoal(true);

    try {
      const res = await fetch("/api/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          title: title.trim(),
          targetMetric: targetMetric.trim() || null,
          currentFocus: currentFocus.trim() || null,
        }),
      });
      if (res.ok) {
        setTitle("");
        setTargetMetric("");
        setCurrentFocus("");
        await loadGoals();
      }
    } catch (err) {
      console.error("Failed to add goal:", err);
    } finally {
      setIsSavingGoal(false);
    }
  }

  async function handleDeleteGoal(id: number) {
    try {
      const res = await fetch(`/api/goals?id=${id}`, { method: "DELETE" });
      if (res.ok) {
        setGoals((prev) => prev.filter((g) => g.id !== id));
      }
    } catch (err) {
      console.error("Failed to delete goal:", err);
    }
  }

  async function handleGradeSport(sport: "swimming" | "running") {
    setGradingSport(sport);
    try {
      const res = await fetch("/api/sports/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sport }),
      });
      if (res.ok) {
        const data: SportGradeResult = await res.json();
        if (sport === "swimming") setSwimEval(data);
        else setRunEval(data);
      }
    } catch (err) {
      console.error("Failed to grade sport progression:", err);
    } finally {
      setGradingSport(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Multi-Goal Manager */}
      <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 bg-white dark:bg-zinc-900 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
            Active training goals ({goals.length})
          </h2>
          <p className="text-xs text-zinc-500">
            Run multiple concurrent goals across physique, swimming progression, and running.
          </p>
        </div>

        {goals.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {goals.map((g) => (
              <div
                key={g.id}
                className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 space-y-1 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="uppercase text-[10px] font-semibold px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200">
                    {g.category}
                  </span>
                  <button
                    onClick={() => handleDeleteGoal(g.id)}
                    className="text-red-600 hover:text-red-700 text-[11px]"
                  >
                    Remove
                  </button>
                </div>
                <p className="font-semibold text-zinc-950 dark:text-zinc-100">
                  {g.title}
                </p>
                {(g.currentFocus || g.targetMetric) && (
                  <p className="text-zinc-500">
                    {g.currentFocus ? `Focus: ${g.currentFocus}` : ""}
                    {g.currentFocus && g.targetMetric ? " • " : ""}
                    {g.targetMetric ? `Target: ${g.targetMetric}` : ""}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={handleAddGoal}
          className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800 text-xs"
        >
          <select
            value={category}
            onChange={(e) =>
              setCategory(e.target.value as "general" | "swimming" | "running")
            }
            className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
          >
            <option value="swimming">Swimming</option>
            <option value="running">Running</option>
            <option value="general">General</option>
          </select>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Goal title (e.g. Learn all 4 strokes, or Sub-25m 5K)"
            className="sm:col-span-4 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
          />
          <input
            type="text"
            value={currentFocus}
            onChange={(e) => setCurrentFocus(e.target.value)}
            placeholder="Current focus (e.g. Breaststroke)"
            className="sm:col-span-3 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
          />
          <input
            type="text"
            value={targetMetric}
            onChange={(e) => setTargetMetric(e.target.value)}
            placeholder="Target metric"
            className="sm:col-span-2 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
          />
          <button
            type="submit"
            disabled={isSavingGoal || !title.trim()}
            className="sm:col-span-1 px-3 py-2 rounded-lg bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950 font-medium disabled:opacity-50"
          >
            Add
          </button>
        </form>
      </div>

      {/* Swimming & Running Coach Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Swimming Coach */}
        <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 bg-white dark:bg-zinc-900 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                Swimming Progression Coach
              </h3>
              <p className="text-xs text-zinc-500">
                {trends?.swimming.totalSessions ?? 0} sessions &bull;{" "}
                {trends?.swimming.totalDistanceM ?? 0} m total
              </p>
            </div>
            <button
              onClick={() => handleGradeSport("swimming")}
              disabled={gradingSport === "swimming"}
              className="px-3 py-1.5 rounded-lg bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 text-xs font-medium disabled:opacity-50"
            >
              {gradingSport === "swimming" ? "Grading..." : "Analyze swim"}
            </button>
          </div>

          {trends && trends.swimming.byStroke.length > 0 && (
            <div className="flex flex-wrap gap-2 text-[11px]">
              {trends.swimming.byStroke.map((s) => (
                <span
                  key={s.stroke}
                  className="px-2 py-1 rounded bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 capitalize"
                >
                  {s.stroke}: {s.distanceM}m ({formatPace(s.avgPacePer100mSec)}/100m)
                </span>
              ))}
            </div>
          )}

          {swimEval && (
            <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-100 dark:border-zinc-800 space-y-2 text-xs">
              <div className="flex justify-between items-center font-semibold">
                <span>Swim Grade</span>
                <span>{swimEval.evaluation.coachGrade}</span>
              </div>
              <p className="text-zinc-700 dark:text-zinc-300">
                {swimEval.evaluation.trendSummary}
              </p>
              <p className="text-zinc-600 dark:text-zinc-400">
                <strong>Readiness:</strong> {swimEval.evaluation.readinessAssessment}
              </p>
              {swimEval.evaluation.nextSessionPlan && (
                <p className="text-zinc-600 dark:text-zinc-400">
                  <strong>Next session:</strong> {swimEval.evaluation.nextSessionPlan}
                </p>
              )}
              {swimEval.evaluation.youtubeSearchQueries.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {swimEval.evaluation.youtubeSearchQueries.map((q) => (
                    <a
                      key={q}
                      href={`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2 py-1 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 underline text-[11px]"
                    >
                      YouTube: {q}
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Running Coach */}
        <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 bg-white dark:bg-zinc-900 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                Running Progression Coach
              </h3>
              <p className="text-xs text-zinc-500">
                {trends?.running.totalSessions ?? 0} sessions &bull;{" "}
                {trends?.running.totalDistanceKm ?? 0} km &bull;{" "}
                {formatPace(trends?.running.avgPaceSecPerKm ?? null)}/km
              </p>
            </div>
            <button
              onClick={() => handleGradeSport("running")}
              disabled={gradingSport === "running"}
              className="px-3 py-1.5 rounded-lg bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 text-xs font-medium disabled:opacity-50"
            >
              {gradingSport === "running" ? "Grading..." : "Analyze runs"}
            </button>
          </div>

          {runEval && (
            <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-100 dark:border-zinc-800 space-y-2 text-xs">
              <div className="flex justify-between items-center font-semibold">
                <span>Run Grade</span>
                <span>{runEval.evaluation.coachGrade}</span>
              </div>
              <p className="text-zinc-700 dark:text-zinc-300">
                {runEval.evaluation.trendSummary}
              </p>
              <p className="text-zinc-600 dark:text-zinc-400">
                <strong>Readiness:</strong> {runEval.evaluation.readinessAssessment}
              </p>
              {runEval.evaluation.nextSessionPlan && (
                <p className="text-zinc-600 dark:text-zinc-400">
                  <strong>Next session:</strong> {runEval.evaluation.nextSessionPlan}
                </p>
              )}
              {runEval.evaluation.youtubeSearchQueries.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {runEval.evaluation.youtubeSearchQueries.map((q) => (
                    <a
                      key={q}
                      href={`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2 py-1 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 underline text-[11px]"
                    >
                      YouTube: {q}
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
