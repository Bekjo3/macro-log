import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { isPrismaNotFoundError, readJsonObject } from "@/app/lib/api-utils";

const VALID_STROKES = [
  "freestyle",
  "backstroke",
  "breaststroke",
  "butterfly",
  "mixed",
  "kickboard",
  "unknown",
];

function inferStrokeFromNote(note: string): string | null {
  const lower = note.toLowerCase();
  if (lower.includes("breast")) return "breaststroke";
  if (lower.includes("back")) return "backstroke";
  if (lower.includes("butter") || lower.includes("fly")) return "butterfly";
  if (lower.includes("free") || lower.includes("crawl")) return "freestyle";
  if (lower.includes("kick")) return "kickboard";
  return null;
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const workoutLogId = parseInt(id, 10);
    if (isNaN(workoutLogId) || workoutLogId < 1) {
      return NextResponse.json({ error: "Invalid workout ID." }, { status: 400 });
    }

    const parsed = await readJsonObject(req);
    if (!parsed.ok) return parsed.response;
    const { overrideStroke, correctionNote, text, laps } = parsed.data;

    const existing = await prisma.workoutLog.findUnique({
      where: { id: workoutLogId },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Workout not found." }, { status: 404 });
    }

    const noteText = correctionNote || text || null;

    if (Array.isArray(laps) && laps.length > 0) {
      for (const lapUpdate of laps.slice(0, 500)) {
        if (!lapUpdate || typeof lapUpdate !== "object") continue;
        const lu = lapUpdate as Record<string, unknown>;
        const lapId = parseInt(String(lu.id), 10);
        const stroke = String(lu.strokeType || "").toLowerCase();
        if (!isNaN(lapId) && VALID_STROKES.includes(stroke)) {
          await prisma.workoutLap.updateMany({
            where: { id: lapId, workoutLogId },
            data: { strokeType: stroke, userCorrected: true },
          });
        }
      }
    } else {
      const targetStroke = overrideStroke
        ? String(overrideStroke).toLowerCase()
        : noteText
        ? inferStrokeFromNote(String(noteText))
        : null;

      if (targetStroke && VALID_STROKES.includes(targetStroke)) {
        await prisma.workoutLap.updateMany({
          where: { workoutLogId },
          data: {
            strokeType: targetStroke,
            userCorrected: true,
          },
        });
      }
    }

    const updatedWorkout = await prisma.workoutLog.update({
      where: { id: workoutLogId },
      data: {
        ...(noteText !== null
          ? { correctionNote: String(noteText).trim().slice(0, 1000) }
          : {}),
      },
      include: {
        laps: { orderBy: { lapNumber: "asc" } },
      },
    });

    return NextResponse.json({ workoutLog: updatedWorkout });
  } catch (err: unknown) {
    if (isPrismaNotFoundError(err)) {
      return NextResponse.json({ error: "Workout not found." }, { status: 404 });
    }
    console.error("Error updating swim laps:", err);
    return NextResponse.json(
      { error: "Failed to update swim laps." },
      { status: 500 }
    );
  }
}
