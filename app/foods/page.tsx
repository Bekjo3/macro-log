import { Suspense } from "react";
import { connection } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { getLocalIsoDate } from "@/app/lib/date";
import FoodsClient from "@/app/components/FoodsClient";

async function FoodsData() {
  await connection();
  const todayDate = getLocalIsoDate();

  const [foods, logs, profile] = await Promise.all([
    prisma.foodItem.findMany({
      orderBy: { name: "asc" },
    }),
    prisma.dailyFoodLog.findMany({
      where: { date: todayDate },
      include: { foodItem: true },
      orderBy: { id: "desc" },
    }),
    prisma.userProfile.findFirst({ where: { id: 1 } }),
  ]);

  return (
    <FoodsClient
      initialFoods={foods}
      initialLogs={logs}
      initialTsomMode={Boolean(profile?.tsomMode)}
      todayDate={todayDate}
    />
  );
}

export default function FoodsPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-xs text-zinc-500">Loading food library...</div>}>
      <FoodsData />
    </Suspense>
  );
}
