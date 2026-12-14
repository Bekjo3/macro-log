"use client";

import { useState, useEffect, useCallback } from "react";

interface FoodItemRecord {
  id: number;
  name: string;
  servingUnit: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  isFasting: boolean;
}

interface DailyFoodLogRecord {
  id: number;
  date: string;
  foodItemId: number;
  quantity: number;
  mealSlot: string;
  foodItem: FoodItemRecord;
}

interface ParsedPreview {
  name: string;
  servingUnit: string;
  quantity: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  isFasting: boolean;
}

interface FoodsClientProps {
  initialFoods: FoodItemRecord[];
  initialLogs: DailyFoodLogRecord[];
  initialTsomMode: boolean;
  todayDate: string;
}

export default function FoodsClient({
  initialFoods,
  initialLogs,
  initialTsomMode,
  todayDate,
}: FoodsClientProps) {
  const [selectedDate, setSelectedDate] = useState<string>(todayDate);
  const [foods, setFoods] = useState<FoodItemRecord[]>(initialFoods);
  const [logs, setLogs] = useState<DailyFoodLogRecord[]>(initialLogs);
  const [tsomMode, setTsomMode] = useState<boolean>(initialTsomMode);

  function getOffsetDate(baseIso: string, deltaDays: number): string {
    const [y, m, d] = baseIso.split("-").map(Number);
    const dt = new Date(y, m - 1, d + deltaDays);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  }
  const yesterdayDate = getOffsetDate(todayDate, -1);

  const [description, setDescription] = useState("");
  const [mealSlot, setMealSlot] = useState("lunch");
  const [search, setSearch] = useState("");
  const [quantities, setQuantities] = useState<Record<number, number>>({});

  const [preview, setPreview] = useState<ParsedPreview | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [loggingId, setLoggingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const refreshFoods = useCallback(
    async (activeTsom: boolean, targetDate: string) => {
      try {
        const res = await fetch(
          `/api/foods?tsomOnly=${activeTsom ? "true" : "false"}&date=${targetDate}`
        );
        if (res.ok) {
          const data = await res.json();
          setFoods(data.foods || []);
          setLogs(data.logs || []);
        }
      } catch (err) {
        console.error("Failed to refresh food library:", err);
      }
    },
    []
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlDate = params.get("date");
    if (urlDate && /^\d{4}-\d{2}-\d{2}$/.test(urlDate) && urlDate !== todayDate) {
      setSelectedDate(urlDate);
      refreshFoods(initialTsomMode, urlDate);
    }
  }, [initialTsomMode, refreshFoods, todayDate]);

  useEffect(() => {
    function onTsomChanged(e: Event) {
      const custom = e as CustomEvent<{ tsomMode: boolean }>;
      const next = Boolean(custom.detail?.tsomMode);
      setTsomMode(next);
      refreshFoods(next, selectedDate);
    }
    window.addEventListener("tsom-mode-changed", onTsomChanged);
    return () => window.removeEventListener("tsom-mode-changed", onTsomChanged);
  }, [refreshFoods, selectedDate]);

  async function handleDateChange(nextDate: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) return;
    setSelectedDate(nextDate);
    await refreshFoods(tsomMode, nextDate);
  }

  async function handleParsePreview(e: React.FormEvent) {
    e.preventDefault();
    if (!description.trim()) return;

    setIsParsing(true);
    setError(null);
    setStatusMessage(null);

    try {
      const res = await fetch("/api/foods/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: description.trim(),
          mealSlot,
          date: selectedDate,
          save: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to parse meal.");
      }
      setPreview(data.parsed);
      if (data.cached) {
        setStatusMessage("Matched saved library food (0 AI calls).");
      }
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setIsParsing(false);
    }
  }

  async function handleSavePreview() {
    if (!preview) return;
    setIsSaving(true);
    setError(null);

    try {
      const res = await fetch("/api/foods/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mealSlot,
          date: selectedDate,
          parsedOverride: preview,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save food item.");
      }
      setStatusMessage(
        `Saved "${data.foodItem.name}" and logged to ${mealSlot} (${selectedDate}).`
      );
      setPreview(null);
      setDescription("");
      await refreshFoods(tsomMode, selectedDate);
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setIsSaving(false);
    }
  }

  async function handleLogSaved(food: FoodItemRecord) {
    setLoggingId(food.id);
    setError(null);
    setStatusMessage(null);
    const qty = quantities[food.id] || 1;

    try {
      const res = await fetch("/api/foods/log-saved", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          foodItemId: food.id,
          quantity: qty,
          mealSlot,
          date: selectedDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to log saved food.");
      }
      setStatusMessage(
        `Logged ${qty}x ${food.name} (${mealSlot} on ${selectedDate}) with 0 AI calls.`
      );
      await refreshFoods(tsomMode, selectedDate);
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setLoggingId(null);
    }
  }

  async function handleDeleteLog(logId: number) {
    try {
      const res = await fetch(`/api/foods?logId=${logId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setLogs((prev) => prev.filter((l) => l.id !== logId));
      }
    } catch (err) {
      console.error("Failed to delete log entry:", err);
    }
  }

  async function handleDeleteFoodItem(foodId: number, name: string) {
    if (!confirm(`Delete "${name}" from your saved food library?`)) return;
    try {
      const res = await fetch(`/api/foods?id=${foodId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await refreshFoods(tsomMode, selectedDate);
      }
    } catch (err) {
      console.error("Failed to delete food item:", err);
    }
  }

  const visibleFoods = foods.filter((f) => {
    if (tsomMode && !f.isFasting) return false;
    if (search.trim()) {
      return f.name.toLowerCase().includes(search.trim().toLowerCase());
    }
    return true;
  });

  const totals = logs.reduce(
    (acc, l) => ({
      calories: acc.calories + l.foodItem.calories * l.quantity,
      protein: acc.protein + l.foodItem.proteinG * l.quantity,
      carbs: acc.carbs + l.foodItem.carbsG * l.quantity,
      fat: acc.fat + l.foodItem.fatG * l.quantity,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );

  return (
    <div className="space-y-8 sm:space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-4 sm:pb-5">
        <div className="space-y-1.5">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Food library &amp; meal log
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
            Log once, reuse forever. Describe new meals in plain text once to save macros, then tap saved items to re-log with zero extra AI calls.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => handleDateChange(todayDate)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              selectedDate === todayDate
                ? "bg-zinc-950 text-white border-zinc-950 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                : "border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => handleDateChange(yesterdayDate)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              selectedDate === yesterdayDate
                ? "bg-zinc-950 text-white border-zinc-950 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                : "border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
          >
            Yesterday
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) handleDateChange(e.target.value);
            }}
            aria-label="Log date"
            className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono text-zinc-900 dark:text-zinc-100"
          />
        </div>
      </div>

      {selectedDate !== todayDate && (
        <div className="px-3.5 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
          <span>
            Backfilling meals for <strong className="font-mono">{selectedDate}</strong>
          </span>
          <button
            type="button"
            onClick={() => handleDateChange(todayDate)}
            className="underline font-medium hover:opacity-80"
          >
            Return to today
          </button>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm flex items-center justify-between dark:bg-red-950/40 dark:border-red-900/60 dark:text-red-300">
          <span>{error}</span>
          <button
            onClick={() => setError(null)}
            className="text-xs font-medium underline ml-3"
          >
            Dismiss
          </button>
        </div>
      )}

      {statusMessage && (
        <div className="p-3.5 rounded-lg bg-zinc-100 border border-zinc-200 text-zinc-800 text-xs sm:text-sm flex items-center justify-between dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-200">
          <span>{statusMessage}</span>
          <button
            onClick={() => setStatusMessage(null)}
            className="text-xs font-medium underline ml-3"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Natural Language Parser + Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleParsePreview}
          className="lg:col-span-7 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 bg-white dark:bg-zinc-900 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Log new meal
            </h2>
            <select
              value={mealSlot}
              onChange={(e) => setMealSlot(e.target.value)}
              className="text-xs px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200"
            >
              <option value="breakfast">Breakfast</option>
              <option value="lunch">Lunch</option>
              <option value="dinner">Dinner</option>
              <option value="snack">Snack</option>
            </select>
          </div>

          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="Describe what you ate (e.g. 200g grilled chicken breast with 1 cup white rice and broccoli)"
            className="w-full p-3 text-xs sm:text-sm border border-zinc-200 dark:border-zinc-700 rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-zinc-400 resize-none"
          />

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isParsing || !description.trim()}
              className="w-full sm:w-auto px-4 py-2 bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white text-xs sm:text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
            >
              {isParsing ? "Estimating macros..." : "Parse meal"}
            </button>
          </div>
        </form>

        {/* Parsed Preview Card */}
        <div className="lg:col-span-5 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 bg-white dark:bg-zinc-900 min-h-[200px] flex flex-col justify-center">
          {!preview ? (
            <div className="text-center text-xs text-zinc-500 space-y-1">
              <p className="font-medium text-zinc-700 dark:text-zinc-300">
                No meal parsed yet
              </p>
              <p>
                Enter a plain-text food description to preview calories, protein, carbs, fat, and Tsom status before saving.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] text-zinc-500 block">
                    Normalized item
                  </span>
                  <h3 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                    {preview.name}
                  </h3>
                  <span className="text-xs text-zinc-500">
                    {preview.quantity} &times; {preview.servingUnit}
                  </span>
                </div>
                {preview.isFasting && (
                  <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 font-medium">
                    Tsom-safe
                  </span>
                )}
              </div>

              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="p-2 rounded bg-zinc-50 dark:bg-zinc-950">
                  <span className="text-[10px] text-zinc-500 block">Calories</span>
                  <span className="text-sm font-bold">{preview.calories}</span>
                </div>
                <div className="p-2 rounded bg-zinc-50 dark:bg-zinc-950">
                  <span className="text-[10px] text-zinc-500 block">Protein</span>
                  <span className="text-sm font-bold">{preview.proteinG}g</span>
                </div>
                <div className="p-2 rounded bg-zinc-50 dark:bg-zinc-950">
                  <span className="text-[10px] text-zinc-500 block">Carbs</span>
                  <span className="text-sm font-bold">{preview.carbsG}g</span>
                </div>
                <div className="p-2 rounded bg-zinc-50 dark:bg-zinc-950">
                  <span className="text-[10px] text-zinc-500 block">Fat</span>
                  <span className="text-sm font-bold">{preview.fatG}g</span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleSavePreview}
                  disabled={isSaving}
                  className="flex-1 py-2 px-3 bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 text-xs sm:text-sm font-medium rounded-lg disabled:opacity-50"
                >
                  {isSaving ? "Saving..." : `Save & log to ${mealSlot}`}
                </button>
                <button
                  onClick={() => setPreview(null)}
                  className="py-2 px-3 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                >
                  Discard
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Saved Food Library */}
      <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 sm:p-6 bg-white dark:bg-zinc-900 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Saved food library ({visibleFoods.length})
            </h2>
            <p className="text-xs text-zinc-500">
              Tap &ldquo;+ Log&rdquo; to add to {selectedDate === todayDate ? "today's" : `${selectedDate}'s`} {mealSlot} with zero AI calls.
            </p>
          </div>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search saved foods..."
            className="w-full sm:w-64 px-3 py-1.5 text-xs sm:text-sm rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-zinc-400"
          />
        </div>

        {visibleFoods.length === 0 ? (
          <div className="py-10 text-center space-y-1.5">
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              {tsomMode
                ? "No fasting-compliant foods match your search"
                : "Your food library is empty"}
            </p>
            <p className="text-xs text-zinc-500 max-w-sm mx-auto">
              Parse a meal above to save it here permanently for one-tap reuse.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {visibleFoods.map((food) => {
              const qty = quantities[food.id] || 1;
              return (
                <div
                  key={food.id}
                  className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/60 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-sm text-zinc-950 dark:text-zinc-100">
                        {food.name}
                      </span>
                      {food.isFasting && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 flex-shrink-0">
                          Tsom
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-500 flex items-center gap-2 flex-wrap">
                      <span>{Math.round(food.calories)} kcal / {food.servingUnit}</span>
                      <span>&bull;</span>
                      <span>{food.proteinG}g P</span>
                      <span>&bull;</span>
                      <span>{food.carbsG}g C</span>
                      <span>&bull;</span>
                      <span>{food.fatG}g F</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-800">
                    <div className="flex items-center gap-1.5">
                      <select
                        value={qty}
                        onChange={(e) =>
                          setQuantities((prev) => ({
                            ...prev,
                            [food.id]: Number(e.target.value),
                          }))
                        }
                        className="text-xs px-1.5 py-1 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                      >
                        <option value={0.5}>0.5x</option>
                        <option value={1}>1x</option>
                        <option value={1.5}>1.5x</option>
                        <option value={2}>2x</option>
                      </select>
                      <button
                        onClick={() => handleLogSaved(food)}
                        disabled={loggingId === food.id}
                        className="px-2.5 py-1 rounded bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 text-xs font-medium disabled:opacity-50"
                      >
                        {loggingId === food.id ? "Logging..." : "+ Log"}
                      </button>
                    </div>
                    <button
                      onClick={() => handleDeleteFoodItem(food.id, food.name)}
                      className="text-[11px] text-zinc-400 hover:text-red-600"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected Date Food Log */}
      <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 sm:p-6 bg-white dark:bg-zinc-900 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
            {selectedDate === todayDate ? "Today's logged meals" : "Logged meals"} ({selectedDate})
          </h2>
          <div className="text-xs text-zinc-600 dark:text-zinc-400 font-medium">
            {Math.round(totals.calories)} kcal &bull; {Math.round(totals.protein)}g P &bull;{" "}
            {Math.round(totals.carbs)}g C &bull; {Math.round(totals.fat)}g F
          </div>
        </div>

        {logs.length === 0 ? (
          <p className="text-xs text-zinc-500 py-4 text-center">
            No meals logged {selectedDate === todayDate ? "today" : `on ${selectedDate}`} yet.
          </p>
        ) : (
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {logs.map((entry) => (
              <div
                key={entry.id}
                className="py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
              >
                <div>
                  <span className="font-medium text-zinc-950 dark:text-zinc-100">
                    {entry.foodItem.name}
                  </span>{" "}
                  <span className="text-zinc-500">
                    ({entry.quantity} &times; {entry.foodItem.servingUnit} &bull; {entry.mealSlot})
                  </span>
                </div>
                <div className="flex items-center gap-3 flex-shrink-0">
                  <span className="font-medium text-zinc-800 dark:text-zinc-200">
                    {Math.round(entry.foodItem.calories * entry.quantity)} kcal &bull;{" "}
                    {Math.round(entry.foodItem.proteinG * entry.quantity)}g P
                  </span>
                  <button
                    onClick={() => handleDeleteLog(entry.id)}
                    className="text-xs text-red-600 hover:text-red-700"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
