import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { prisma } from "@/app/lib/prisma";
import { getGeminiModel } from "@/app/lib/gemini";
import { isValidIsoDate } from "@/app/lib/api-utils";
import { getLocalTimeContext } from "@/app/lib/date";
import { requireApiSession } from "@/app/lib/auth";

const coachSchema = {
  type: Type.OBJECT,
  properties: {
    overallRating: {
      type: Type.NUMBER,
      description:
        "A score from 1.0 to 10.0 evaluating how well today's workouts and food intake aligned with the user's specific training goals.",
    },
    staminaScore: {
      type: Type.NUMBER,
      description:
        "A score from 1.0 to 10.0 evaluating stamina, endurance, and conditioning progress based on today's workouts.",
    },
    hypertrophyScore: {
      type: Type.NUMBER,
      description:
        "A score from 1.0 to 10.0 evaluating muscle growth, retention, and nutritional support for gaining lean weight.",
    },
    assessmentSummary: {
      type: Type.STRING,
      description:
        "A concise, honest 1-2 sentence evaluation of today's workouts and nutrition against the user's goal in normal, direct human words with no marketing fluff.",
    },
    actionAdvice: {
      type: Type.STRING,
      description:
        "Direct, actionable advice on what specific calories, macros, or recovery steps the user needs right now.",
    },
  },
  required: [
    "overallRating",
    "staminaScore",
    "hypertrophyScore",
    "assessmentSummary",
    "actionAdvice",
  ],
};

const EMPTY_EVALUATION = {
  isEvaluated: false,
  overallRating: 0,
  staminaScore: 0,
  hypertrophyScore: 0,
  assessmentSummary: "",
  actionAdvice: "",
};

async function loadCoachSnapshot(dateParam: string | null) {
  const timeCtx = getLocalTimeContext();
  const today = dateParam || timeCtx.isoDate;
  const isToday = today === timeCtx.isoDate;

  const [profile, activeGoals, todayWorkouts, todayFoodLogs] = await Promise.all([
    prisma.userProfile.findFirst({ where: { id: 1 } }),
    prisma.trainingGoal.findMany({ where: { isActive: true } }),
    prisma.workoutLog.findMany({ where: { date: today } }),
    prisma.dailyFoodLog.findMany({
      where: { date: today },
      include: { foodItem: true },
    }),
  ]);

  const tsomMode = Boolean(profile?.tsomMode);
  const savedFoods = await prisma.foodItem.findMany({
    where: tsomMode ? { isFasting: true } : {},
    orderBy: { proteinG: "desc" },
    take: 25,
  });

  const activeBurn = todayWorkouts.reduce((sum, w) => sum + w.activeCalories, 0);
  const totalWorkoutMinutes = todayWorkouts.reduce(
    (sum, w) => sum + w.durationMinutes,
    0
  );

  const caloriesConsumed = todayFoodLogs.reduce(
    (sum, f) => sum + f.foodItem.calories * f.quantity,
    0
  );
  const proteinConsumed = todayFoodLogs.reduce(
    (sum, f) => sum + f.foodItem.proteinG * f.quantity,
    0
  );

  const baselineCalories = profile?.dailyCalorieTarget ?? 0;
  const baselineProtein = profile?.dailyProteinTarget ?? 0;

  // Deterministic daily target calibration: baseline + active calories burned from workouts
  const adjustedCalorieTarget = baselineCalories + activeBurn;
  const remainingCalories = Math.max(0, adjustedCalorieTarget - caloriesConsumed);
  const remainingProtein = Math.max(0, baselineProtein - proteinConsumed);

  const trainingDirective = profile?.trainingDirective || "";
  const currentWeight = profile?.weightKg && profile.weightKg > 0 ? profile.weightKg : null;
  const targetWeight = profile?.targetWeightKg && profile.targetWeightKg > 0 ? profile.targetWeightKg : null;
  const height = profile?.heightCm && profile.heightCm > 0 ? profile.heightCm : null;

  return {
    timeCtx,
    today,
    isToday,
    activeGoals,
    todayWorkouts,
    todayFoodLogs,
    savedFoods,
    tsomMode,
    trainingDirective,
    currentWeight,
    targetWeight,
    height,
    activeBurn,
    totalWorkoutMinutes,
    caloriesConsumed,
    proteinConsumed,
    baselineCalories,
    baselineProtein,
    adjustedCalorieTarget,
    remainingCalories,
    remainingProtein,
  };
}

type CoachSnapshot = Awaited<ReturnType<typeof loadCoachSnapshot>>;

function buildCoachResponse(
  snapshot: CoachSnapshot,
  evaluation = EMPTY_EVALUATION
) {
  return NextResponse.json({
    date: snapshot.today,
    profile: {
      currentWeightKg: snapshot.currentWeight,
      targetWeightKg: snapshot.targetWeight,
      heightCm: snapshot.height,
      trainingDirective: snapshot.trainingDirective,
      tsomMode: snapshot.tsomMode,
    },
    intake: {
      consumedCalories: Math.round(snapshot.caloriesConsumed),
      consumedProtein: Math.round(snapshot.proteinConsumed),
      activeBurn: snapshot.activeBurn,
      totalWorkoutMinutes: snapshot.totalWorkoutMinutes,
    },
    targets: {
      baselineCalories: snapshot.baselineCalories,
      baselineProtein: snapshot.baselineProtein,
      adjustedCalorieTarget: snapshot.adjustedCalorieTarget,
      remainingCalories: Math.round(snapshot.remainingCalories),
      remainingProtein: Math.round(snapshot.remainingProtein),
    },
    evaluation,
  });
}

export async function GET(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const { searchParams } = new URL(req.url);
    const dateParam = searchParams.get("date");
    if (dateParam && !isValidIsoDate(dateParam)) {
      return NextResponse.json(
        { error: "date must be a valid YYYY-MM-DD value." },
        { status: 400 }
      );
    }

    const snapshot = await loadCoachSnapshot(dateParam);
    return buildCoachResponse(snapshot);
  } catch (err: unknown) {
    const error = err as Error & { digest?: string };
    if (error.digest === "NEXT_PRERENDER_INTERRUPTED") {
      throw err;
    }
    console.error("Error loading coach targets:", error);
    return NextResponse.json(
      { error: error.message || "Failed to load daily targets." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;

  try {
    const { searchParams } = new URL(req.url);
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const rawDate =
      typeof body.date === "string" ? body.date : searchParams.get("date");
    const dateParam = rawDate?.trim() || null;

    if (dateParam && !isValidIsoDate(dateParam)) {
      return NextResponse.json(
        { error: "date must be a valid YYYY-MM-DD value." },
        { status: 400 }
      );
    }

    const snapshot = await loadCoachSnapshot(dateParam);
    const {
      timeCtx,
      today,
      isToday,
      activeGoals,
      todayWorkouts,
      todayFoodLogs,
      savedFoods,
      tsomMode,
      trainingDirective,
      currentWeight,
      targetWeight,
      height,
      activeBurn,
      totalWorkoutMinutes,
      caloriesConsumed,
      proteinConsumed,
      baselineCalories,
      baselineProtein,
      adjustedCalorieTarget,
      remainingCalories,
      remainingProtein,
    } = snapshot;

    let evaluation = { ...EMPTY_EVALUATION };
    const hasActivityOrIntake = todayWorkouts.length > 0 || todayFoodLogs.length > 0;
    const apiKey = process.env.GEMINI_API_KEY;

    if (apiKey && hasActivityOrIntake) {
      try {
        const ai = new GoogleGenAI({ apiKey });
        const prompt = `You are a direct, pragmatic sports nutrition and training coach.
Analyze the user's logged day against their personal training directive and physical stats.

USER STATS & TRAINING DIRECTIVE:
- Date Being Evaluated: ${today} (${isToday ? `Today — current local time is ${timeCtx.timeLabel} (${timeCtx.period}) in ${timeCtx.timeZone}` : "Historical / past date"})
- Orthodox Fasting (Tsom Mode): ${tsomMode ? "ACTIVE — strictly plant-based / vegan ONLY (NO meat, poultry, fish, dairy, Greek yogurt, whey, milk, cheese, butter, or eggs)." : "Inactive (all foods allowed)"}
- Current Weight: ${currentWeight ? `${currentWeight} kg` : "Not specified"}
- Target Weight: ${targetWeight ? `${targetWeight} kg` : "Not specified"}
- Height: ${height ? `${height} cm` : "Not specified"}
- User's Main Directive: "${trainingDirective || "Not specified"}"
- Active Multi-Sport Goals: ${
  activeGoals.length > 0
    ? JSON.stringify(
        activeGoals.map((g) => ({
          category: g.category,
          title: g.title,
          targetMetric: g.targetMetric,
          currentFocus: g.currentFocus,
        }))
      )
    : "None"
}

TODAY'S ACTIVITY:
- Workouts Logged: ${
          todayWorkouts.length > 0
            ? JSON.stringify(
                todayWorkouts.map((w) => ({
                  type: w.workoutType,
                  durationMinutes: w.durationMinutes,
                  activeCalories: w.activeCalories,
                  totalVolumeKg: w.totalVolumeKg,
                  muscleGroups: w.muscleGroups,
                }))
              )
            : "No workouts logged yet today"
        }
- Total Workout Duration: ${totalWorkoutMinutes} minutes
- Total Active Workout Burn: ${activeBurn} kcal

TODAY'S NUTRITION & CALIBRATED TARGETS:
- Baseline Calorie Target: ${baselineCalories} kcal
- Calibrated Calorie Target (Baseline + Active Burn): ${adjustedCalorieTarget} kcal
- Calories Consumed: ${Math.round(caloriesConsumed)} kcal
- Remaining Calories to Hit Target: ${Math.round(remainingCalories)} kcal
- Baseline Protein Target: ${baselineProtein} g
- Protein Consumed: ${Math.round(proteinConsumed)} g
- Remaining Protein to Hit Target: ${Math.round(remainingProtein)} g
- Foods Logged On ${today}: ${
          todayFoodLogs.length > 0
            ? JSON.stringify(
                todayFoodLogs.map((l) => ({
                  name: l.foodItem.name,
                  quantity: l.quantity,
                  unit: l.foodItem.servingUnit,
                  mealSlot: l.mealSlot,
                  calories: Math.round(l.foodItem.calories * l.quantity),
                  proteinG: Math.round(l.foodItem.proteinG * l.quantity),
                }))
              )
            : "None logged yet"
        }
- Saved Food Library (${tsomMode ? "Tsom-safe only" : "All saved"}, top protein options): ${
          savedFoods.length > 0
            ? savedFoods
                .slice(0, 12)
                .map((f) => `${f.name} (${Math.round(f.calories)} kcal, ${Math.round(f.proteinG)}g P per ${f.servingUnit})`)
                .join("; ")
            : "Empty"
        }

EVALUATION INSTRUCTIONS:
1. Rate the day honestly from 1.0 to 10.0 based on how well today's activity and food intake support the user's stated training directive.
2. Consider competing demands: if the user logged high-volume endurance work alongside strength or weight goals, evaluate whether their food intake offsets the calorie burn.
3. STRICTLY respect Tsom Mode: if ACTIVE, NEVER recommend animal or dairy foods (no Greek yogurt, whey, milk, eggs, chicken, fish, etc.); recommend practical plant-based/fasting options instead (e.g. lentils/misir/shiro, tofu/tempeh, pea/soy protein, edamame, roasted chickpeas, peanut butter on whole grain, soy milk smoothies).
4. Tailor actionAdvice to the actual time context (${isToday ? `${timeCtx.timeLabel} (${timeCtx.period})` : "past date — focus on recovery/takeaways for tomorrow rather than eating right now"}): do not assume bedtime during the day, and at late night suggest quick realistic options rather than full cooking.
5. Vary food suggestions cleanly based on remaining macros and what wasn't already eaten today — never repeat the same generic snack template.
6. Keep the tone direct and realistic, with no marketing fluff. Provide a 1-2 sentence assessmentSummary and specific actionAdvice.`;

        const response = await ai.models.generateContent({
          model: getGeminiModel(),
          contents: [{ text: prompt }],
          config: {
            responseMimeType: "application/json",
            responseSchema: coachSchema,
          },
        });

        if (response.text) {
          const parsed = JSON.parse(response.text);
          evaluation = {
            isEvaluated: true,
            overallRating: Number(parsed.overallRating?.toFixed(1) || 0),
            staminaScore: Number(parsed.staminaScore?.toFixed(1) || 0),
            hypertrophyScore: Number(parsed.hypertrophyScore?.toFixed(1) || 0),
            assessmentSummary: parsed.assessmentSummary || "",
            actionAdvice: parsed.actionAdvice || "",
          };
        }
      } catch (geminiError) {
        console.error("Gemini coach evaluation error:", geminiError);
      }
    }

    return buildCoachResponse(snapshot, evaluation);
  } catch (err: unknown) {
    const error = err as Error & { digest?: string };
    if (error.digest === "NEXT_PRERENDER_INTERRUPTED") {
      throw err;
    }
    console.error("Error in coach evaluation:", error);
    return NextResponse.json(
      { error: error.message || "Failed to calculate daily coach rating." },
      { status: 500 }
    );
  }
}
