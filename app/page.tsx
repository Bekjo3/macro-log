import { Suspense } from "react";
import { connection } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { getLocalIsoDate } from "@/app/lib/date";
import DashboardClient from "@/app/components/DashboardClient";

async function DashboardData() {
  await connection();
  const todayDate = getLocalIsoDate();

  const [profile, workoutCount, foodCount, recentWorkouts, aggregateCalories, todayFoodLogs] =
    await Promise.all([
      prisma.userProfile.findFirst({ where: { id: 1 } }),
      prisma.workoutLog.count(),
      prisma.foodItem.count(),
      prisma.workoutLog.findMany({
        take: 5,
        orderBy: [{ date: "desc" }, { id: "desc" }],
        select: {
          id: true,
          date: true,
          workoutType: true,
          activeCalories: true,
          durationMinutes: true,
          muscleGroups: true,
        },
      }),
      prisma.workoutLog.aggregate({
        _sum: { activeCalories: true },
      }),
      prisma.dailyFoodLog.findMany({
        where: { date: todayDate },
        include: { foodItem: true },
        orderBy: { id: "desc" },
      }),
    ]);

  const totalCaloriesBurned = aggregateCalories._sum.activeCalories || 0;

  return (
    <DashboardClient
      initialProfile={profile}
      workoutCount={workoutCount}
      foodCount={foodCount}
      totalCaloriesBurned={totalCaloriesBurned}
      recentWorkouts={recentWorkouts}
      initialFoodLogs={todayFoodLogs}
    />
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-xs text-zinc-500">Loading dashboard...</div>}>
      <DashboardData />
    </Suspense>
  );
}
