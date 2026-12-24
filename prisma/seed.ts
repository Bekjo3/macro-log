import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "../app/generated/prisma/client";
import fs from "fs";
import path from "path";
import { resolveSqliteDbUrl } from "../app/lib/db-path";

const RAW_IMAGE_BASE =
  "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/";

interface RawFreeExercise {
  id: string;
  name: string;
  force?: string | null;
  level?: string | null;
  mechanic?: string | null;
  equipment?: string | null;
  primaryMuscles?: string[];
  secondaryMuscles?: string[];
  instructions?: string[];
  category?: string;
  images?: string[];
}

const MUSCLE_NORMALIZE: Record<string, string> = {
  abdominals: "core",
  quadriceps: "quads",
  hamstrings: "hamstrings",
  calves: "calves",
  glutes: "glutes",
  adductors: "adductors",
  abductors: "abductors",
  chest: "chest",
  lats: "lats",
  "middle back": "middle_back",
  "lower back": "lower_back",
  traps: "traps",
  shoulders: "shoulders",
  biceps: "biceps",
  triceps: "triceps",
  forearms: "forearms",
  neck: "shoulders",
};

const EQUIPMENT_NORMALIZE: Record<string, string> = {
  "body only": "bodyweight",
  "e-z curl bar": "barbell",
  kettlebells: "kettlebell",
};

function inferSubRegion(name: string, targetMuscle: string): string {
  const lower = name.toLowerCase();

  if (targetMuscle === "shoulders") {
    if (
      /rear|reverse|face pull|bent.?over.*(raise|fly)|external rotation|scapular/.test(
        lower
      )
    ) {
      return "rear_delts";
    }
    if (/lateral|side raise|upright row|cuban/.test(lower)) {
      return "lateral_delts";
    }
    return "front_delts";
  }

  if (targetMuscle === "chest") {
    if (/incline|low.?to.?high|low\s+cable|reverse.?grip/.test(lower)) {
      return "upper_chest";
    }
    if (/decline|dip|high.?to.?low|high\s+cable|^cable crossover$/.test(lower)) {
      return "lower_chest";
    }
    return "mid_chest";
  }

  if (targetMuscle === "lats") return "lats_width";
  if (targetMuscle === "middle_back") return "mid_back_thickness";
  if (targetMuscle === "lower_back") return "lower_back";
  if (targetMuscle === "traps") return "upper_traps";

  if (targetMuscle === "triceps") {
    if (/overhead|french|skull|lying.*extension|jm press/.test(lower)) {
      return "triceps_long_head";
    }
    return "triceps_lateral_head";
  }

  if (targetMuscle === "biceps") {
    if (/hammer|reverse|preacher|incline|zottman|concentration/.test(lower)) {
      return "biceps_brachialis_peak";
    }
    return "biceps_short_long";
  }

  if (targetMuscle === "core") {
    if (/twist|side|oblique|woodchop|windshield|pallof/.test(lower)) {
      return "obliques";
    }
    return "abs";
  }

  return targetMuscle;
}

const dbUrl = resolveSqliteDbUrl();
const adapter = new PrismaLibSql({ url: dbUrl });
const prisma = new PrismaClient({ adapter } as never);

async function main() {
  const ifEmpty = process.argv.includes("--if-empty");
  if (ifEmpty) {
    const existingCount = await prisma.exercise.count();
    if (existingCount > 0) {
      console.log(`Seed skipped (--if-empty): ${existingCount} exercises already present.`);
      return;
    }
  }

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

  const jsonPath = path.resolve(process.cwd(), "prisma/free-exercise-db.json");
  const rawList: RawFreeExercise[] = JSON.parse(
    fs.readFileSync(jsonPath, "utf-8")
  );

  // Remove unreferenced legacy exercises so catalog mirrors Free Exercise DB cleanly
  await prisma.exercise.deleteMany({
    where: { workoutSets: { none: {} } },
  });

  const BATCH_SIZE = 50;
  for (let i = 0; i < rawList.length; i += BATCH_SIZE) {
    const batch = rawList.slice(i, i + BATCH_SIZE);
    await prisma.$transaction(
      batch.map((raw) => {
        const primaryRaw = (raw.primaryMuscles?.[0] || "core").toLowerCase();
        const targetMuscle = MUSCLE_NORMALIZE[primaryRaw] || "core";
        const secondaryMuscles = (raw.secondaryMuscles || [])
          .map((m) => MUSCLE_NORMALIZE[m.toLowerCase()] || m.toLowerCase())
          .join(", ");
        const rawEquip = (raw.equipment || "body only").toLowerCase();
        const equipment = EQUIPMENT_NORMALIZE[rawEquip] || rawEquip;
        const subRegion = inferSubRegion(raw.name, targetMuscle);
        const imageUrl = raw.images?.[0]
          ? `${RAW_IMAGE_BASE}${raw.images[0]}`
          : null;
        const secondaryImageUrl = raw.images?.[1]
          ? `${RAW_IMAGE_BASE}${raw.images[1]}`
          : null;
        const instructions =
          raw.instructions && raw.instructions.length > 0
            ? raw.instructions.join("\n")
            : null;

        return prisma.exercise.upsert({
          where: { name: raw.name },
          update: {
            targetMuscle,
            subRegion,
            secondaryMuscles: secondaryMuscles || null,
            category: raw.category || "strength",
            equipment,
            level: raw.level || null,
            mechanic: raw.mechanic || null,
            force: raw.force || null,
            imageUrl,
            secondaryImageUrl,
            instructions,
          },
          create: {
            name: raw.name,
            targetMuscle,
            subRegion,
            secondaryMuscles: secondaryMuscles || null,
            category: raw.category || "strength",
            equipment,
            level: raw.level || null,
            mechanic: raw.mechanic || null,
            force: raw.force || null,
            imageUrl,
            secondaryImageUrl,
            instructions,
          },
        });
      })
    );
  }

  const totalAfterDb = await prisma.exercise.count();
  const explicitExercises = [
    {
      name: "Low-to-High Cable Fly",
      targetMuscle: "chest",
      subRegion: "upper_chest",
      secondaryMuscles: "shoulders",
      category: "strength",
      equipment: "cable",
      level: "intermediate",
      mechanic: "isolation",
      force: "push",
      imageUrl: null,
      secondaryImageUrl: null,
      instructions:
        "Set both cable pulleys to the lowest position and step forward into a staggered stance.\nWith a slight bend in your elbows, sweep your hands upward and together in front of your upper chest/collarbone.\nPause briefly at peak contraction, then lower slowly under control back to the starting stretch.",
    },
    {
      name: "High-to-Low Cable Fly",
      targetMuscle: "chest",
      subRegion: "lower_chest",
      secondaryMuscles: "shoulders",
      category: "strength",
      equipment: "cable",
      level: "intermediate",
      mechanic: "isolation",
      force: "push",
      imageUrl: null,
      secondaryImageUrl: null,
      instructions:
        "Set both cable pulleys above head height and step forward with a slight forward torso lean.\nKeep a slight bend in your elbows and pull your hands downward and together in front of your lower chest/upper abs.\nSqueeze the lower pecs at the bottom, then return slowly under control until you feel a chest stretch.",
    },
    {
      name: "Machine Chest Press",
      targetMuscle: "chest",
      subRegion: "mid_chest",
      secondaryMuscles: "shoulders, triceps",
      category: "strength",
      equipment: "machine",
      level: "beginner",
      mechanic: "compound",
      force: "push",
      imageUrl: null,
      secondaryImageUrl: null,
      instructions:
        "Adjust the seat so the handles line up across your mid-chest and plant your feet firmly on the floor.\nPress the handles forward until your elbows are nearly extended without locking out.\nLower slowly until the handles return near chest height under control.",
    },
    {
      name: "High-Foot Leg Press (Hamstrings & Glutes)",
      targetMuscle: "hamstrings",
      subRegion: "hamstrings",
      secondaryMuscles: "glutes, quads",
      category: "strength",
      equipment: "machine",
      level: "beginner",
      mechanic: "compound",
      force: "push",
      imageUrl: null,
      secondaryImageUrl: null,
      instructions:
        "Place your feet high and slightly wider on the leg press platform to shift emphasis onto your hamstrings and glutes.\nRelease the safeties and lower the sled slowly while keeping your lower back pressed flat against the pad.\nDrive through your heels back up without locking your knees.",
    },
    {
      name: "Dumbbell Preacher Curl",
      targetMuscle: "biceps",
      subRegion: "biceps_brachialis_peak",
      secondaryMuscles: "forearms",
      category: "strength",
      equipment: "dumbbell",
      level: "beginner",
      mechanic: "isolation",
      force: "pull",
      imageUrl: null,
      secondaryImageUrl: null,
      instructions:
        "Rest the back of your upper arm flat against the preacher pad with your armpit snug against the top edge.\nCurl the dumbbell upward smoothly while keeping your shoulder and elbow fixed against the pad.\nLower slowly under control to a nearly full stretch.",
    },
  ];

  for (const ex of explicitExercises) {
    await prisma.exercise.upsert({
      where: { name: ex.name },
      update: ex,
      create: ex,
    });
  }

  const total = await prisma.exercise.count();
  console.log(
    `Seed complete: 1 UserProfile, ${total} exercises (${totalAfterDb} Free Exercise DB + ${explicitExercises.length} explicit)`
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
