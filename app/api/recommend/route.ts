import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { prisma } from "@/app/lib/prisma";
import { getGeminiModel } from "@/app/lib/gemini";
import { getLocalTimeContext } from "@/app/lib/date";
import { requireApiSession } from "@/app/lib/auth";

const recommendSchema = {
  type: Type.OBJECT,
  properties: {
    suggestions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
            description: "Name of the recommended food or meal.",
          },
          calories: { type: Type.INTEGER },
          proteinG: { type: Type.INTEGER },
          carbsG: { type: Type.INTEGER },
          fatG: { type: Type.INTEGER },
          fromSavedLibrary: {
            type: Type.BOOLEAN,
            description: "True if this matches an existing item from the user's saved library.",
          },
          reason: {
            type: Type.STRING,
            description: "Short 1-sentence reason explaining how it fits today's remaining macros.",
          },
        },
        required: ["name", "calories", "proteinG", "carbsG", "fatG", "fromSavedLibrary", "reason"],
      },
    },
  },
  required: ["suggestions"],
};

export async function POST(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const body = await req.json().catch(() => ({}));
    const timeCtx = getLocalTimeContext();
    const today = body.date || timeCtx.isoDate;

    const [profile, todayLogs, todayWorkouts] = await Promise.all([
      prisma.userProfile.findFirst({ where: { id: 1 } }),
      prisma.dailyFoodLog.findMany({
        where: { date: today },
        include: { foodItem: true },
      }),
      prisma.workoutLog.findMany({ where: { date: today } }),
    ]);

    const tsomMode = Boolean(profile?.tsomMode);

    const savedFoods = await prisma.foodItem.findMany({
      where: tsomMode ? { isFasting: true } : {},
      orderBy: { name: "asc" },
      take: 40,
    });

    const activeBurn = todayWorkouts.reduce((sum, w) => sum + w.activeCalories, 0);
    const consumedCalories = todayLogs.reduce(
      (sum, l) => sum + l.foodItem.calories * l.quantity,
      0
    );
    const consumedProtein = todayLogs.reduce(
      (sum, l) => sum + l.foodItem.proteinG * l.quantity,
      0
    );

    const baseCalories = profile?.dailyCalorieTarget ?? 0;
    const baseProtein = profile?.dailyProteinTarget ?? 0;
    const adjustedCalories = baseCalories > 0 ? baseCalories + activeBurn : activeBurn;
    const remainingCalories = Math.max(0, adjustedCalories - Math.round(consumedCalories));
    const remainingProtein = Math.max(0, baseProtein - Math.round(consumedProtein));

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      // Deterministic fallback from saved library if Gemini key is absent
      return NextResponse.json({
        tsomMode,
        remainingCalories,
        remainingProtein,
        suggestions: savedFoods.slice(0, 4).map((f) => ({
          name: f.name,
          calories: Math.round(f.calories),
          proteinG: Math.round(f.proteinG),
          carbsG: Math.round(f.carbsG),
          fatG: Math.round(f.fatG),
          fromSavedLibrary: true,
          reason: `Saved ${tsomMode ? "Tsom-safe " : ""}option (${Math.round(f.proteinG)}g protein, ${Math.round(f.calories)} kcal).`,
        })),
      });
    }

    const ai = new GoogleGenAI({ apiKey });
    const prompt = `You are a practical sports nutrition coach.
Suggest 3 to 4 realistic next-meal ideas tailored to what the user has left today.

CONSTRAINTS & REMAINING TARGETS:
- Date & Local Time: ${today} (${today === timeCtx.isoDate ? `${timeCtx.timeLabel} (${timeCtx.period}) in ${timeCtx.timeZone}` : "Historical / backfill date"})
- Orthodox Fasting (Tsom Mode): ${tsomMode ? "ACTIVE — strictly plant-based / vegan ONLY (no meat, poultry, fish, dairy, Greek yogurt, whey, milk, butter, or eggs)." : "Inactive (all foods allowed)"}
- Daily Calibrated Calorie Target: ${adjustedCalories} kcal (base ${baseCalories} + active workout burn ${activeBurn})
- Calories Consumed So Far: ${Math.round(consumedCalories)} kcal
- Remaining Calories: ${remainingCalories} kcal
- Remaining Protein: ${remainingProtein} g
- Training Directive: ${profile?.trainingDirective || "Not specified"}
- Already Logged Today: ${todayLogs.map((l) => `${l.foodItem.name} (${l.quantity}x, ${l.mealSlot})`).join(", ") || "None yet"}

SAVED FOOD LIBRARY (${savedFoods.length} items matching current filter):
${savedFoods.map((f) => `- ${f.name}: ${f.calories} kcal, ${f.proteinG}g P, ${f.carbsG}g C, ${f.fatG}g F (${f.servingUnit})`).join("\n") || "Empty"}

INSTRUCTIONS:
- Prioritize matching or combining items from the user's Saved Food Library where appropriate, plus 1-2 fresh options tailored to the current time of day (${timeCtx.period}) that don't repeat what was already logged today.
- If Tsom Mode is ACTIVE, every single recommendation MUST be strictly vegan / Orthodox fasting compliant.
- Keep each reason direct and concise (1 sentence).`;

    const response = await ai.models.generateContent({
      model: getGeminiModel(),
      contents: [{ text: prompt }],
      config: {
        responseMimeType: "application/json",
        responseSchema: recommendSchema,
      },
    });

    if (!response.text) {
      return NextResponse.json(
        { error: "Empty recommendation response from Gemini." },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(response.text);
    return NextResponse.json({
      tsomMode,
      remainingCalories,
      remainingProtein,
      suggestions: parsed.suggestions || [],
    });
  } catch (err: unknown) {
    const error = err as Error;
    console.error("Error generating meal recommendations:", error);
    return NextResponse.json(
      { error: error.message || "Failed to recommend meals." },
      { status: 500 }
    );
  }
}
