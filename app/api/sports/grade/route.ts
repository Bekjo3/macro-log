import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { prisma } from "@/app/lib/prisma";
import { getGeminiModel } from "@/app/lib/gemini";
import {
  computeRunningTrends,
  computeSwimmingTrends,
} from "@/app/lib/sport-trends";
import { requireApiSession } from "@/app/lib/auth";

const sportGradeSchema = {
  type: Type.OBJECT,
  properties: {
    coachGrade: {
      type: Type.STRING,
      description: "Grade such as A, B+, B, C, or — if no sessions.",
    },
    trendSummary: {
      type: Type.STRING,
      description:
        "2-3 sentences summarizing multi-session progress/regression based on the deterministic DB trends.",
    },
    readinessAssessment: {
      type: Type.STRING,
      description:
        "Clear assessment of readiness toward the user's stated sport goal (e.g. whether current stroke efficiency is ready to progress to the next stroke, or race pace readiness).",
    },
    nextSessionPlan: {
      type: Type.STRING,
      description:
        "Specific drills, intervals, or target sets for the next workout session.",
    },
    youtubeSearchQueries: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        "2 to 3 specific technique video search queries for YouTube (e.g. 'breaststroke glide timing drill streamline').",
    },
  },
  required: [
    "coachGrade",
    "trendSummary",
    "readinessAssessment",
    "nextSessionPlan",
    "youtubeSearchQueries",
  ],
};

export async function GET(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const [swimming, running] = await Promise.all([
      computeSwimmingTrends(),
      computeRunningTrends(),
    ]);
    return NextResponse.json({ swimming, running });
  } catch (err: unknown) {
    const error = err as Error;
    console.error("Error computing sport trends:", error);
    return NextResponse.json(
      { error: error.message || "Failed to compute sport trends." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const body = await req.json().catch(() => ({}));
    const sport =
      String(body.sport || "swimming").toLowerCase() === "running"
        ? "running"
        : "swimming";

    const goals = await prisma.trainingGoal.findMany({
      where: { category: sport, isActive: true },
    });

    if (sport === "swimming") {
      const swimTrends = await computeSwimmingTrends();
      if (swimTrends.totalSessions === 0) {
        return NextResponse.json({
          sport,
          trends: swimTrends,
          evaluation: {
            coachGrade: "—",
            trendSummary: "No swimming sessions logged yet.",
            readinessAssessment:
              "Import swim sessions via Apple Health or screenshots to track trends.",
            nextSessionPlan: "",
            youtubeSearchQueries: [],
          },
        });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return NextResponse.json({
          sport,
          trends: swimTrends,
          evaluation: {
            coachGrade: "B",
            trendSummary: `Tracked ${swimTrends.totalSessions} swimming session(s) in the database.`,
            readinessAssessment:
              "Set GEMINI_API_KEY in .env.local to unlock AI coaching and technique drill recommendations.",
            nextSessionPlan: "",
            youtubeSearchQueries: [],
          },
        });
      }

      const ai = new GoogleGenAI({ apiKey });
      const prompt = `You are a direct, technical swim coach.
Analyze the swimmer's computed multi-month database trends and last ${swimTrends.recentSessions.length} detailed sessions (including any user stroke correction notes).

ACTIVE SWIMMING GOALS:
${goals.length > 0 ? JSON.stringify(goals) : "Improve stroke efficiency, glide, and 4-stroke progression."}

MULTI-MONTH SWIM TRENDS (computed deterministically across all stored sessions):
${JSON.stringify({
  totalSessions: swimTrends.totalSessions,
  sessionsLast90d: swimTrends.sessionsLast90d,
  totalDistanceM: swimTrends.totalDistanceM,
  byStroke: swimTrends.byStroke,
})}

LAST ${swimTrends.recentSessions.length} DETAILED SESSIONS (with lap splits & user corrections):
${JSON.stringify(swimTrends.recentSessions)}

COACHING INSTRUCTIONS:
- Respect user correctionNote if present (e.g. if user noted Apple Watch misclassified breaststroke as mixed/freestyle).
- Evaluate pace per 100m, stroke count / glide efficiency, and consistency across sessions.
- If the user has a multi-stroke goal (e.g. starting with one stroke before advancing to the next), clearly state whether their current stroke metrics are ready to progress or need more consolidation.
- Prescribe concrete drills for the next pool session and 2-3 specific YouTube technique search queries.`;

      const response = await ai.models.generateContent({
        model: getGeminiModel(),
        contents: [{ text: prompt }],
        config: {
          responseMimeType: "application/json",
          responseSchema: sportGradeSchema,
        },
      });

      if (!response.text) {
        return NextResponse.json(
          { error: "Empty response from Gemini sport coach." },
          { status: 502 }
        );
      }

      return NextResponse.json({
        sport,
        trends: swimTrends,
        evaluation: JSON.parse(response.text),
      });
    }

    const runTrends = await computeRunningTrends();
    if (runTrends.totalSessions === 0) {
      return NextResponse.json({
        sport,
        trends: runTrends,
        evaluation: {
          coachGrade: "—",
          trendSummary: "No running sessions logged yet.",
          readinessAssessment:
            "Import running sessions via Apple Health or screenshots to track trends.",
          nextSessionPlan: "",
          youtubeSearchQueries: [],
        },
      });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({
        sport,
        trends: runTrends,
        evaluation: {
          coachGrade: "B",
          trendSummary: `Tracked ${runTrends.totalSessions} running session(s) in the database.`,
          readinessAssessment:
            "Set GEMINI_API_KEY in .env.local to unlock AI coaching and pacing recommendations.",
          nextSessionPlan: "",
          youtubeSearchQueries: [],
        },
      });
    }

    const ai = new GoogleGenAI({ apiKey });
    const prompt = `You are a direct, practical running coach.
Analyze the runner's computed multi-month database trends and last ${runTrends.recentSessions.length} detailed sessions.

ACTIVE RUNNING GOALS:
${goals.length > 0 ? JSON.stringify(goals) : "Build aerobic pace and endurance."}

MULTI-MONTH RUNNING TRENDS:
${JSON.stringify({
  totalSessions: runTrends.totalSessions,
  totalDistanceKm: runTrends.totalDistanceKm,
  last30dDistanceKm: runTrends.last30dDistanceKm,
  totalElevationGainM: runTrends.totalElevationGainM,
  avgPaceSecPerKm: runTrends.avgPaceSecPerKm,
  last30dPaceSecPerKm: runTrends.last30dPaceSecPerKm,
  bestPaceSecPerKm: runTrends.bestPaceSecPerKm,
})}

LAST ${runTrends.recentSessions.length} DETAILED RUN SESSIONS:
${JSON.stringify(runTrends.recentSessions)}

COACHING INSTRUCTIONS:
- Evaluate pace trends, heart rate efficiency, elevation gain, and volume progression.
- Recommend the next running workout (e.g. easy aerobic recovery run, threshold tempo, or track intervals) and 2-3 YouTube form/pacing search queries.`;

    const response = await ai.models.generateContent({
      model: getGeminiModel(),
      contents: [{ text: prompt }],
      config: {
        responseMimeType: "application/json",
        responseSchema: sportGradeSchema,
      },
    });

    if (!response.text) {
      return NextResponse.json(
        { error: "Empty response from Gemini sport coach." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      sport,
      trends: runTrends,
      evaluation: JSON.parse(response.text),
    });
  } catch (err: unknown) {
    const error = err as Error;
    console.error("Error in sport coach:", error);
    return NextResponse.json(
      { error: error.message || "Failed to grade sport progression." },
      { status: 500 }
    );
  }
}
