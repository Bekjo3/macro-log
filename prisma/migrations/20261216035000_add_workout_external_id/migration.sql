-- AlterTable
ALTER TABLE "WorkoutLog" ADD COLUMN "externalId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "WorkoutLog_externalId_key" ON "WorkoutLog"("externalId");
