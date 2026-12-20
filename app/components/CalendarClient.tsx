"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import type { CalendarDaySummary } from "@/app/api/calendar/route";

interface CalendarResponse {
  month: string;
  daysInMonth: number;
  baselineCalories: number;
  baselineProtein: number;
  summary: {
    daysCaloriesMet: number;
    daysWithWorkouts: number;
    totalWorkouts: number;
  };
  days: Record<string, CalendarDaySummary>;
}

interface DayCoachResult {
  evaluation: {
    isEvaluated?: boolean;
    overallRating: number;
    staminaScore: number;
    hypertrophyScore: number;
    assessmentSummary: string;
    actionAdvice: string;
  };
}

function getAdjacentMonth(monthStr: string, offset: number): string {
  const [y, m] = monthStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + offset, 1));
  return dt.toISOString().slice(0, 7);
}

function formatMonthTitle(monthStr: string): string {
  if (!monthStr) return "Loading...";
  const [y, m] = monthStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 1));
  return dt.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function CalendarClient({
  embedded = false,
}: {
  embedded?: boolean;
}) {
  const [todayStr, setTodayStr] = useState("");
  const [month, setMonth] = useState("");
  const [calendarData, setCalendarData] = useState<CalendarResponse | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [isLoading, setIsLoading] = useState(true);
  const [dayCoach, setDayCoach] = useState<DayCoachResult | null>(null);
  const [isGradingDay, setIsGradingDay] = useState(false);

  useEffect(() => {
    const now = new Date();
    const localToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    setTodayStr(localToday);
    setMonth(localToday.slice(0, 7));
    setSelectedDate(localToday);
  }, []);

  useEffect(() => {
    if (!month) return;
    let active = true;
    async function loadMonth() {
      setIsLoading(true);
      try {
        const res = await fetch(`/api/calendar?month=${month}`);
        if (res.ok && active) {
          const data: CalendarResponse = await res.json();
          setCalendarData(data);
        }
      } catch (err) {
        console.error("Failed to fetch calendar month:", err);
      } finally {
        if (active) setIsLoading(false);
      }
    }
    loadMonth();
    return () => {
      active = false;
    };
  }, [month]);

  useEffect(() => {
    setDayCoach(null);
  }, [selectedDate]);

  async function handleGradeSelectedDay() {
    if (!selectedDate) return;
    setIsGradingDay(true);
    try {
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: selectedDate }),
      });
      if (res.ok) {
        const data = await res.json();
        setDayCoach(data);
      }
    } catch (err) {
      console.error("Failed to evaluate selected day:", err);
    } finally {
      setIsGradingDay(false);
    }
  }

  const [year, mon] = month ? month.split("-").map(Number) : [2026, 1];
  const firstDayOfWeek = month ? new Date(Date.UTC(year, mon - 1, 1)).getUTCDay() : 0;
  const daysInMonth = calendarData?.daysInMonth || 30;

  const cells: Array<{ dayNum: number | null; dateStr: string | null }> = [];
  if (month) {
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({ dayNum: null, dateStr: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${month}-${String(d).padStart(2, "0")}`;
      cells.push({ dayNum: d, dateStr });
    }
  }

  const activeDay = calendarData?.days[selectedDate] || null;

  return (
    <div id="calendar-section" className="space-y-6 sm:space-y-8">
      <div
        className={`${
          embedded ? "pt-2" : "border-b border-zinc-200 dark:border-zinc-800 pb-4 sm:pb-5"
        } flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
      >
        <div>
          {embedded ? (
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              Training &amp; Nutrition Calendar
            </h2>
          ) : (
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              Training &amp; Nutrition Calendar
            </h1>
          )}
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Track daily calorie and protein targets hit, workouts completed, and backfill missed days.
          </p>
        </div>

        {calendarData && (
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              Active days: <strong>{calendarData.summary.daysWithWorkouts}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300">
              Calories met: <strong>{calendarData.summary.daysCaloriesMet}</strong>
            </span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Monthly Calendar Grid */}
        <div className="lg:col-span-7 min-w-0 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5 bg-white dark:bg-zinc-900 space-y-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setMonth(getAdjacentMonth(month, -1))}
              className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              &larr; Prev
            </button>
            <h2 className="text-sm sm:text-base font-semibold text-zinc-950 dark:text-zinc-50">
              {formatMonthTitle(month)}
            </h2>
            <button
              type="button"
              onClick={() => setMonth(getAdjacentMonth(month, 1))}
              className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              Next &rarr;
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center text-[11px] font-medium text-zinc-500">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((wd) => (
              <div key={wd} className="py-1 min-w-0">
                {wd}
              </div>
            ))}
          </div>

          {isLoading ? (
            <div className="py-16 text-center text-xs text-zinc-500">
              Loading calendar...
            </div>
          ) : (
            <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
              {cells.map((cell, idx) => {
                if (!cell.dateStr || !cell.dayNum) {
                  return <div key={`empty-${idx}`} className="aspect-square" />;
                }
                const summary = calendarData?.days[cell.dateStr];
                const isSelected = selectedDate === cell.dateStr;
                const isToday = todayStr === cell.dateStr;

                let toneClass =
                  "border-zinc-100 dark:border-zinc-800 bg-zinc-50/40 dark:bg-zinc-950/40";
                if (summary?.status === "hit") {
                  toneClass =
                    "border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30";
                } else if (summary?.status === "partial") {
                  toneClass =
                    "border-amber-200 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30";
                }

                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => setSelectedDate(cell.dateStr!)}
                    className={`min-w-0 aspect-square p-1 sm:p-1.5 rounded-lg border text-left flex flex-col justify-between transition-all ${toneClass} ${
                      isSelected
                        ? "ring-2 ring-zinc-900 dark:ring-zinc-100"
                        : "hover:border-zinc-400"
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`text-[11px] font-semibold ${
                          isToday
                            ? "underline text-zinc-950 dark:text-white"
                            : "text-zinc-800 dark:text-zinc-200"
                        }`}
                      >
                        {cell.dayNum}
                      </span>
                      {summary && summary.workoutCount > 0 && (
                        <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                      )}
                    </div>

                    {summary && (summary.workoutCount > 0 || summary.caloriesConsumed > 0) && (
                      <div className="space-y-0.5 text-[9px] leading-tight text-zinc-600 dark:text-zinc-400 hidden sm:block">
                        {summary.caloriesConsumed > 0 && (
                          <div className="truncate">{summary.caloriesConsumed} kcal</div>
                        )}
                        {summary.activeBurn > 0 && (
                          <div className="text-orange-600 dark:text-orange-400 truncate">
                            -{summary.activeBurn} burn
                          </div>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap gap-4 text-[11px] text-zinc-500 pt-1">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded bg-emerald-400/70 inline-block" />
              Targets hit
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded bg-amber-400/70 inline-block" />
              Logged (partial)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-orange-500 inline-block" />
              Workout logged
            </span>
          </div>
        </div>

        {/* Selected Day Details & Backfill Actions */}
        <div className="lg:col-span-5 min-w-0 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5 bg-white dark:bg-zinc-900 space-y-5">
          <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-800 pb-3">
            <div>
              <span className="text-[11px] text-zinc-500 block">Selected date</span>
              <h2 className="text-base font-semibold font-mono text-zinc-950 dark:text-zinc-50">
                {selectedDate}
              </h2>
            </div>
            <button
              type="button"
              onClick={handleGradeSelectedDay}
              disabled={isGradingDay}
              className="px-3 py-1.5 rounded-lg bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950 text-xs font-medium disabled:opacity-50"
            >
              {isGradingDay ? "Scoring..." : "Evaluate day"}
            </button>
          </div>

          {activeDay ? (
            <>
              {/* Macro & Target Status */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-100 dark:border-zinc-800">
                  <span className="text-zinc-500 block">Calories</span>
                  <span className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                    {activeDay.caloriesConsumed} / {activeDay.adjustedCalorieTarget} kcal
                  </span>
                  <span className="block text-[11px] mt-0.5 text-zinc-500">
                    {activeDay.adjustedCalorieTarget > 0
                      ? activeDay.caloriesMet
                        ? "Target met"
                        : `${Math.max(0, activeDay.adjustedCalorieTarget - activeDay.caloriesConsumed)} kcal short`
                      : "Set target on Training page"}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-100 dark:border-zinc-800">
                  <span className="text-zinc-500 block">Protein &amp; Burn</span>
                  <span className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                    {activeDay.proteinConsumed} / {activeDay.baselineProtein} g P
                  </span>
                  <span className="block text-[11px] mt-0.5 text-orange-600 dark:text-orange-400">
                    Active burn: {activeDay.activeBurn} kcal
                  </span>
                </div>
              </div>

              {dayCoach && (
                <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-1.5 text-xs">
                  <div className="flex justify-between font-semibold">
                    <span>Coach Score</span>
                    <span>
                      {dayCoach.evaluation.isEvaluated
                        ? `${dayCoach.evaluation.overallRating} / 10`
                        : "0 / 10"}
                    </span>
                  </div>
                  {dayCoach.evaluation.assessmentSummary && (
                    <p className="text-zinc-700 dark:text-zinc-300">
                      {dayCoach.evaluation.assessmentSummary}
                    </p>
                  )}
                  {dayCoach.evaluation.actionAdvice && (
                    <p className="text-zinc-500">{dayCoach.evaluation.actionAdvice}</p>
                  )}
                </div>
              )}

              {/* Workouts for selected date */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Workouts ({activeDay.workouts.length})
                  </h3>
                  <Link
                    href={`/workouts?date=${selectedDate}`}
                    className="text-xs font-medium text-zinc-700 dark:text-zinc-300 underline"
                  >
                    + Log workout for {selectedDate}
                  </Link>
                </div>
                {activeDay.workouts.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    No workouts logged on this date.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {activeDay.workouts.map((w) => (
                      <div
                        key={w.id}
                        className="p-2.5 rounded-lg border border-zinc-100 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/50 flex justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-zinc-900 dark:text-zinc-100 break-words">
                            {w.workoutType}
                          </span>
                          {w.muscleGroups && (
                            <span className="block text-[11px] text-zinc-500 break-words">
                              {w.muscleGroups}
                            </span>
                          )}
                        </div>
                        <div className="text-right font-mono shrink-0">
                          <div>{w.activeCalories} kcal</div>
                          <div className="text-[11px] text-zinc-500">
                            {w.durationMinutes} min
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Meals for selected date */}
              <div className="space-y-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Meals ({activeDay.foodLogs.length})
                  </h3>
                  <Link
                    href={`/foods?date=${selectedDate}`}
                    className="text-xs font-medium text-zinc-700 dark:text-zinc-300 underline"
                  >
                    + Log meal for {selectedDate}
                  </Link>
                </div>
                {activeDay.foodLogs.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    No meals logged on this date.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {activeDay.foodLogs.map((f) => (
                      <div
                        key={f.id}
                        className="p-2 rounded-lg border border-zinc-100 dark:border-zinc-800 flex justify-between gap-2 text-xs"
                      >
                        <span className="min-w-0 break-words">
                          {f.name} ({f.quantity}x &bull; {f.mealSlot})
                        </span>
                        <span className="font-mono text-zinc-600 dark:text-zinc-400 shrink-0">
                          {f.calories} kcal &bull; {f.proteinG}g P
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="text-xs text-zinc-500">
              Select any date inside {formatMonthTitle(month)} to inspect or backfill it.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
