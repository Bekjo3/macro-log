import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";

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
    if (isNaN(workoutLogId)) {
      return NextResponse.json({ error: "Invalid workout ID." }, { status: 400 });
    }

    const body = await req.json();
    const { overrideStroke, correctionNote, text, laps } = body;

    const noteText = correctionNote || text || null;

    if (Array.isArray(laps) && laps.length > 0) {
      for (const lapUpdate of laps) {
        const lapId = parseInt(String(lapUpdate.id), 10);
        const stroke = String(lapUpdate.strokeType || "").toLowerCase();
        if (!isNaN(lapId) && VALID_STROKES.includes(stroke)) {
          await prisma.workoutLap.update({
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
        ...(noteText !== null ? { correctionNote: String(noteText).trim() } : {}),
      },
      include: {
        laps: { orderBy: { lapNumber: "asc" } },
      },
    });

    return NextResponse.json({ workoutLog: updatedWorkout });
  } catch (err: unknown) {
    const error = err as Error;
    console.error("Error updating swim laps:", error);
    return NextResponse.json(
      { error: error.message || "Failed to update swim laps." },
      { status: 500 }
    );
  }
}
