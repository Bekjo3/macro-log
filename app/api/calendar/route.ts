import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { getLocalIsoMonth } from "@/app/lib/date";
import { isValidIsoMonth } from "@/app/lib/api-utils";
import { requireApiSession } from "@/app/lib/auth";

export interface CalendarDaySummary {
  date: string;
  caloriesConsumed: number;
  proteinConsumed: number;
  carbsConsumed: number;
  fatConsumed: number;
  activeBurn: number;
  workoutCount: number;
  adjustedCalorieTarget: number;
  baselineProtein: number;
  caloriesMet: boolean;
  proteinMet: boolean;
  status: "hit" | "partial" | "empty";
  workouts: Array<{
    id: number;
    workoutType: string;
    activeCalories: number;
    durationMinutes: number;
    muscleGroups: string | null;
  }>;
  foodLogs: Array<{
    id: number;
    name: string;
    quantity: number;
    servingUnit: string;
    calories: number;
    proteinG: number;
    mealSlot: string;
  }>;
}

export async function GET(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const { searchParams } = new URL(req.url);
    const now = new Date();
    const defaultMonth = getLocalIsoMonth(now); // YYYY-MM
    const monthParam = searchParams.get("month");
    if (monthParam && !isValidIsoMonth(monthParam)) {
      return NextResponse.json(
        { error: "month must be a valid YYYY-MM value." },
        { status: 400 }
      );
    }
    const month = monthParam || defaultMonth;

    const [yearStr, monStr] = month.split("-");
    const year = parseInt(yearStr, 10);
    const monthIdx = parseInt(monStr, 10) - 1;
    const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();

    const startDate = `${month}-01`;
    const endDate = `${month}-${String(daysInMonth).padStart(2, "0")}`;

    const [profile, workouts, foodLogs] = await Promise.all([
      prisma.userProfile.findFirst({ where: { id: 1 } }),
      prisma.workoutLog.findMany({
        where: { date: { gte: startDate, lte: endDate } },
        orderBy: [{ date: "asc" }, { id: "asc" }],
      }),
      prisma.dailyFoodLog.findMany({
        where: { date: { gte: startDate, lte: endDate } },
        include: { foodItem: true },
        orderBy: [{ date: "asc" }, { id: "asc" }],
      }),
    ]);

    const baselineCalories = profile?.dailyCalorieTarget ?? 0;
    const baselineProtein = profile?.dailyProteinTarget ?? 0;

    const days: Record<string, CalendarDaySummary> = {};
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${month}-${String(d).padStart(2, "0")}`;
      days[dateStr] = {
        date: dateStr,
        caloriesConsumed: 0,
        proteinConsumed: 0,
        carbsConsumed: 0,
        fatConsumed: 0,
        activeBurn: 0,
        workoutCount: 0,
        adjustedCalorieTarget: baselineCalories,
        baselineProtein,
        caloriesMet: false,
        proteinMet: false,
        status: "empty",
        workouts: [],
        foodLogs: [],
      };
    }

    for (const w of workouts) {
      const bucket = days[w.date];
      if (!bucket) continue;
      bucket.activeBurn += w.activeCalories;
      bucket.workoutCount += 1;
      bucket.workouts.push({
        id: w.id,
        workoutType: w.workoutType,
        activeCalories: w.activeCalories,
        durationMinutes: w.durationMinutes,
        muscleGroups: w.muscleGroups,
      });
    }

    for (const f of foodLogs) {
      const bucket = days[f.date];
      if (!bucket) continue;
      const cals = Math.round(f.foodItem.calories * f.quantity);
      const prot = Math.round(f.foodItem.proteinG * f.quantity);
      bucket.caloriesConsumed += cals;
      bucket.proteinConsumed += prot;
      bucket.carbsConsumed += Math.round(f.foodItem.carbsG * f.quantity);
      bucket.fatConsumed += Math.round(f.foodItem.fatG * f.quantity);
      bucket.foodLogs.push({
        id: f.id,
        name: f.foodItem.name,
        quantity: f.quantity,
        servingUnit: f.foodItem.servingUnit,
        calories: cals,
        proteinG: prot,
        mealSlot: f.mealSlot,
      });
    }

    let daysCaloriesMet = 0;
    let daysWithWorkouts = 0;

    for (const day of Object.values(days)) {
      day.adjustedCalorieTarget =
        baselineCalories > 0 ? baselineCalories + day.activeBurn : day.activeBurn;
      day.caloriesMet =
        baselineCalories > 0 &&
        day.caloriesConsumed >= day.adjustedCalorieTarget * 0.9;
      day.proteinMet =
        baselineProtein > 0 && day.proteinConsumed >= day.baselineProtein * 0.9;

      const hasAnyData = day.workoutCount > 0 || day.foodLogs.length > 0;
      if (!hasAnyData) {
        day.status = "empty";
      } else if (
        (baselineCalories > 0 && day.caloriesMet && (baselineProtein === 0 || day.proteinMet)) ||
        (baselineCalories === 0 && day.workoutCount > 0 && day.foodLogs.length > 0)
      ) {
        day.status = "hit";
      } else {
        day.status = "partial";
      }

      if (day.caloriesMet) daysCaloriesMet += 1;
      if (day.workoutCount > 0) daysWithWorkouts += 1;
    }

    return NextResponse.json({
      month,
      daysInMonth,
      baselineCalories,
      baselineProtein,
      summary: {
        daysCaloriesMet,
        daysWithWorkouts,
        totalWorkouts: workouts.length,
      },
      days,
    });
  } catch (err: unknown) {
    const error = err as Error & { digest?: string };
    if (error.digest === "NEXT_PRERENDER_INTERRUPTED") throw err;
    console.error("Error fetching calendar:", error);
    return NextResponse.json(
      { error: error.message || "Failed to load calendar history." },
      { status: 500 }
    );
  }
}
