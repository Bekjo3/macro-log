import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "../app/generated/prisma/client";
import path from "path";
import { EXERCISE_CATALOG } from "./exercises-seed";

const dbUrl = `file:${path.resolve(process.cwd(), "dev.db")}`;
const adapter = new PrismaLibSql({ url: dbUrl });
const prisma = new PrismaClient({ adapter } as never);

async function main() {
  await prisma.userProfile.upsert({
    where: { id: 1 },
    update: {},
    create: {
      weightKg: 0,
      heightCm: 0,
      dailyCalorieTarget: null,
      dailyProteinTarget: null,
      tsomMode: false,
    },
  });

  for (const ex of EXERCISE_CATALOG) {
    await prisma.exercise.upsert({
      where: { name: ex.name },
      update: {
        targetMuscle: ex.targetMuscle,
        secondaryMuscles: ex.secondaryMuscles ?? null,
        category: ex.category,
        equipment: ex.equipment,
      },
      create: {
        name: ex.name,
        targetMuscle: ex.targetMuscle,
        secondaryMuscles: ex.secondaryMuscles ?? null,
        category: ex.category,
        equipment: ex.equipment,
      },
    });
  }

  console.log(`Seed complete: 1 UserProfile, ${EXERCISE_CATALOG.length} exercises`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
