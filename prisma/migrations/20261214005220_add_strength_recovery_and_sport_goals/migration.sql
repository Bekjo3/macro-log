-- CreateTable
CREATE TABLE "Exercise" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "targetMuscle" TEXT NOT NULL,
    "secondaryMuscles" TEXT,
    "category" TEXT NOT NULL,
    "equipment" TEXT
);

-- CreateTable
CREATE TABLE "WorkoutExerciseSet" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "workoutLogId" INTEGER NOT NULL,
    "exerciseId" INTEGER NOT NULL,
    "sets" INTEGER NOT NULL DEFAULT 1,
    "reps" INTEGER,
    "weightKg" REAL,
    CONSTRAINT "WorkoutExerciseSet_workoutLogId_fkey" FOREIGN KEY ("workoutLogId") REFERENCES "WorkoutLog" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WorkoutExerciseSet_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TrainingGoal" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "targetMetric" TEXT,
    "currentFocus" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "WorkoutLap" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "workoutLogId" INTEGER NOT NULL,
    "lapNumber" INTEGER NOT NULL,
    "strokeType" TEXT NOT NULL,
    "durationSec" REAL NOT NULL,
    "distanceM" REAL NOT NULL,
    "strokeCount" INTEGER,
    "restSec" REAL,
    "userCorrected" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "WorkoutLap_workoutLogId_fkey" FOREIGN KEY ("workoutLogId") REFERENCES "WorkoutLog" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WorkoutSplit" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "workoutLogId" INTEGER NOT NULL,
    "splitNumber" INTEGER NOT NULL,
    "distanceM" REAL NOT NULL,
    "durationSec" REAL NOT NULL,
    "avgHeartRate" INTEGER,
    "elevationGainM" REAL,
    CONSTRAINT "WorkoutSplit_workoutLogId_fkey" FOREIGN KEY ("workoutLogId") REFERENCES "WorkoutLog" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_WorkoutLog" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "date" TEXT NOT NULL,
    "workoutType" TEXT NOT NULL,
    "activeCalories" INTEGER NOT NULL,
    "totalCalories" INTEGER NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "avgHeartRate" INTEGER,
    "totalVolumeKg" INTEGER,
    "muscleGroups" TEXT,
    "source" TEXT NOT NULL DEFAULT 'screenshot',
    "elevationGainM" INTEGER,
    "correctionNote" TEXT,
    "rawSummary" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_WorkoutLog" ("activeCalories", "avgHeartRate", "date", "durationMinutes", "id", "muscleGroups", "rawSummary", "totalCalories", "totalVolumeKg", "workoutType") SELECT "activeCalories", "avgHeartRate", "date", "durationMinutes", "id", "muscleGroups", "rawSummary", "totalCalories", "totalVolumeKg", "workoutType" FROM "WorkoutLog";
DROP TABLE "WorkoutLog";
ALTER TABLE "new_WorkoutLog" RENAME TO "WorkoutLog";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Exercise_name_key" ON "Exercise"("name");
