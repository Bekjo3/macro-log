import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { prisma } from "@/app/lib/prisma";
import { getGeminiModel } from "@/app/lib/gemini";
import { calculateMuscleRecovery, TRACKED_MUSCLES } from "@/app/lib/recovery";
import { getLocalIsoDate } from "@/app/lib/date";
import { requireApiSession } from "@/app/lib/auth";

const gradeSchema = {
  type: Type.OBJECT,
  properties: {
    sessionGrade: {
      type: Type.STRING,
      description: "Letter grade such as A, A-, B+, B, C.",
    },
    analysis: {
      type: Type.STRING,
      description:
        "2-4 direct sentences analyzing today's training stimulus, muscle recovery states, AND any sub-muscle heads hit vs missed (e.g. front delts hit vs lateral/rear delts missed).",
    },
    subMuscleGapNotes: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        "Explicit callouts for any muscle groups where only certain heads were hit and others need coverage next time.",
    },
    recommendedTomorrow: {
      type: Type.OBJECT,
      properties: {
        focus: { type: Type.STRING },
        targetMuscles: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        avoidMuscles: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        suggestedExercises: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
      },
      required: ["focus", "targetMuscles", "avoidMuscles", "suggestedExercises"],
    },
  },
  required: [
    "sessionGrade",
    "analysis",
    "subMuscleGapNotes",
    "recommendedTomorrow",
  ],
};

export async function POST(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const body = await req.json().catch(() => ({}));
    const today = body.date || getLocalIsoDate();

    const [profile, goals, todayWorkouts, recovery, catalogExercises] =
      await Promise.all([
        prisma.userProfile.findFirst({ where: { id: 1 } }),
        prisma.trainingGoal.findMany({ where: { isActive: true } }),
        prisma.workoutLog.findMany({
          where: { date: today },
          include: { sets: { include: { exercise: true } } },
        }),
        calculateMuscleRecovery(),
        prisma.exercise.findMany({
          select: { name: true, targetMuscle: true, subRegion: true, equipment: true },
          take: 250,
        }),
      ]);

    const freshMuscles = TRACKED_MUSCLES.filter(
      (m) => recovery.muscles[m].recoveryPct >= 80
    );
    const fatiguedMuscles = TRACKED_MUSCLES.filter(
      (m) => recovery.muscles[m].recoveryPct < 50
    );

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      const targetList = freshMuscles.slice(0, 3);
      const suggested = catalogExercises
        .filter((e) =>
          targetList.includes(e.targetMuscle as (typeof TRACKED_MUSCLES)[number])
        )
        .slice(0, 4)
        .map((e) => e.name);

      return NextResponse.json({
        sessionGrade: todayWorkouts.length > 0 ? "B+" : "—",
        analysis:
          todayWorkouts.length > 0
            ? `Logged ${todayWorkouts.length} session(s) today. ${freshMuscles.length} muscle groups are fresh (80%+) and ${fatiguedMuscles.length} are currently fatigued (<50%).`
            : "No sessions logged today yet. Fresh muscles at 80%+ recovery are ready for training tomorrow.",
        subMuscleGapNotes: recovery.coverageGaps.map((g) => g.note),
        recommendedTomorrow: {
          focus:
            targetList.length > 0
              ? `Target ${targetList.join(", ")}`
              : "Active Recovery",
          targetMuscles: targetList,
          avoidMuscles: fatiguedMuscles,
          suggestedExercises: suggested,
        },
      });
    }

    const ai = new GoogleGenAI({ apiKey });
    const prompt = `You are a strength and conditioning coach.
Grade today's training stimulus and recommend tomorrow's workout targeting fresh (80%+) muscles AND missed sub-muscle heads while avoiding fatigued (<50%) muscles.

USER GOALS:
- Training Directive: "${profile?.trainingDirective || "Not specified"}"
- Active Sport/Training Goals: ${goals.length > 0 ? JSON.stringify(goals) : "None"}

TODAY'S WORKOUTS (${today}):
${
  todayWorkouts.length > 0
    ? JSON.stringify(
        todayWorkouts.map((w) => ({
          type: w.workoutType,
          durationMinutes: w.durationMinutes,
          activeCalories: w.activeCalories,
          muscleGroups: w.muscleGroups,
          sets: w.sets.map((s) => ({
            exercise: s.exercise.name,
            targetMuscle: s.exercise.targetMuscle,
            subRegion: s.exercise.subRegion,
            sets: s.sets,
            reps: s.reps,
            weightKg: s.weightKg,
          })),
        }))
      )
    : "No workouts logged today"
}

DETERMINISTIC MUSCLE RECOVERY STATES (with sub-head breakdown):
${JSON.stringify(
  Object.fromEntries(
    TRACKED_MUSCLES.map((m) => [
      m,
      {
        recoveryPct: recovery.muscles[m].recoveryPct,
        status: recovery.muscles[m].status,
        subHeads: recovery.muscles[m].subHeads,
      },
    ])
  )
)}

DETECTED SUB-MUSCLE COVERAGE GAPS (last 7 days):
${
  recovery.coverageGaps.length > 0
    ? JSON.stringify(recovery.coverageGaps)
    : "None detected"
}

CATALOG EXERCISES SAMPLE (pick 3-5 real names for fresh muscles & missed sub-heads):
${catalogExercises.map((e) => `${e.name} [${e.targetMuscle}${e.subRegion ? `/${e.subRegion}` : ""}]`).join(", ")}

INSTRUCTIONS:
- Explicitly call out any sub-muscle heads that were missed even inside trained muscle groups (e.g. "You hit front delts today, but side/lateral delts and rear delts received 0 sets — cover those next session").
- Recommend targetMuscles >= 80% recovered (or fresh sub-heads) and put fatigued (< 50%) muscles in avoidMuscles.
- Keep analysis direct and concise in plain human language.`;

    const response = await ai.models.generateContent({
      model: getGeminiModel(),
      contents: [{ text: prompt }],
      config: {
        responseMimeType: "application/json",
        responseSchema: gradeSchema,
      },
    });

    if (!response.text) {
      return NextResponse.json(
        { error: "Empty response from Gemini session grader." },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(response.text);
    return NextResponse.json(parsed);
  } catch (err: unknown) {
    const error = err as Error;
    console.error("Error grading recovery session:", error);
    return NextResponse.json(
      { error: error.message || "Failed to grade training session." },
      { status: 500 }
    );
  }
}
