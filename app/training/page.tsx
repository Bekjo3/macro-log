import { Suspense } from "react";
import { connection } from "next/server";
import { prisma } from "@/app/lib/prisma";
import TrainingClient from "@/app/components/TrainingClient";

async function TrainingData() {
  await connection();
  const profile = await prisma.userProfile.findFirst({ where: { id: 1 } });
  return <TrainingClient initialProfile={profile} />;
}

export default function TrainingPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-xs text-zinc-500">
          Loading training page...
        </div>
      }
    >
      <TrainingData />
    </Suspense>
  );
}
