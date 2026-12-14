import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { prisma } from "@/app/lib/prisma";

const foodSchema = {
  type: Type.OBJECT,
  properties: {
    name: {
      type: Type.STRING,
      description:
        "A concise, clean normalized title for the food or meal (e.g., 'Grilled Chicken & Rice', 'Oatmeal with Peanut Butter').",
    },
    servingUnit: {
      type: Type.STRING,
      description:
        "The unit for 1 serving as described (e.g., 'plate', 'bowl', '100g', 'cup', 'serving').",
    },
    quantity: {
      type: Type.NUMBER,
      description:
        "How many servings of servingUnit the user consumed (usually 1 if macros reflect the full described meal).",
    },
    calories: {
      type: Type.NUMBER,
      description: "Estimated calories per 1 servingUnit.",
    },
    proteinG: {
      type: Type.NUMBER,
      description: "Estimated protein in grams per 1 servingUnit.",
    },
    carbsG: {
      type: Type.NUMBER,
      description: "Estimated carbohydrates in grams per 1 servingUnit.",
    },
    fatG: {
      type: Type.NUMBER,
      description: "Estimated fat in grams per 1 servingUnit.",
    },
    isFasting: {
      type: Type.BOOLEAN,
      description:
        "True ONLY if the food is completely plant-based / Orthodox fasting (Tsom) compliant: NO meat, poultry, fish/seafood, dairy, milk, cheese, butter, or eggs. False if any animal product is present.",
    },
  },
  required: [
    "name",
    "servingUnit",
    "quantity",
    "calories",
    "proteinG",
    "carbsG",
    "fatG",
    "isFasting",
  ],
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { description, mealSlot, date, save = true, parsedOverride } = body;
    const todayDate = date || new Date().toISOString().slice(0, 10);
    const slot = mealSlot || "lunch";

    if (parsedOverride) {
      const foodItem = await prisma.foodItem.upsert({
        where: { name: String(parsedOverride.name).trim() },
        update: {
          servingUnit: String(parsedOverride.servingUnit || "serving"),
          calories: Number(parsedOverride.calories) || 0,
          proteinG: Number(parsedOverride.proteinG) || 0,
          carbsG: Number(parsedOverride.carbsG) || 0,
          fatG: Number(parsedOverride.fatG) || 0,
          isFasting: Boolean(parsedOverride.isFasting),
        },
        create: {
          name: String(parsedOverride.name).trim(),
          servingUnit: String(parsedOverride.servingUnit || "serving"),
          calories: Number(parsedOverride.calories) || 0,
          proteinG: Number(parsedOverride.proteinG) || 0,
          carbsG: Number(parsedOverride.carbsG) || 0,
          fatG: Number(parsedOverride.fatG) || 0,
          isFasting: Boolean(parsedOverride.isFasting),
        },
      });

      const logEntry = await prisma.dailyFoodLog.create({
        data: {
          date: todayDate,
          foodItemId: foodItem.id,
          quantity: Number(parsedOverride.quantity) || 1,
          mealSlot: slot,
        },
        include: { foodItem: true },
      });

      return NextResponse.json({ foodItem, logEntry, cached: false }, { status: 201 });
    }

    if (!description || !String(description).trim()) {
      return NextResponse.json(
        { error: "Please provide a food description." },
        { status: 400 }
      );
    }

    const cleanDesc = String(description).trim();

    // Check if an identical named food item already exists (zero AI calls)
    const existing = await prisma.foodItem.findFirst({
      where: { name: cleanDesc },
    });

    if (existing) {
      if (!save) {
        return NextResponse.json({
          parsed: {
            name: existing.name,
            servingUnit: existing.servingUnit,
            quantity: 1,
            calories: existing.calories,
            proteinG: existing.proteinG,
            carbsG: existing.carbsG,
            fatG: existing.fatG,
            isFasting: existing.isFasting,
          },
          cached: true,
        });
      }

      const logEntry = await prisma.dailyFoodLog.create({
        data: {
          date: todayDate,
          foodItemId: existing.id,
          quantity: 1,
          mealSlot: slot,
        },
        include: { foodItem: true },
      });

      return NextResponse.json(
        { foodItem: existing, logEntry, cached: true },
        { status: 201 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured in .env.local." },
        { status: 500 }
      );
    }

    const ai = new GoogleGenAI({ apiKey });
    const prompt = `You are a practical sports nutritionist.
Estimate the calories and macronutrients for the food described below so it can be saved once and reused cleanly later:
"${cleanDesc}"

Rules:
- Normalize the food title cleanly (e.g., "Grilled Chicken Breast with Rice", "Peanut Butter Oats").
- Set isFasting = true ONLY if it contains strictly plant-based/vegan ingredients (no meat, chicken, fish, dairy, milk, cheese, butter, or eggs).`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [{ text: prompt }],
      config: {
        responseMimeType: "application/json",
        responseSchema: foodSchema,
      },
    });

    if (!response.text) {
      return NextResponse.json(
        { error: "Empty response from Gemini." },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(response.text);
    const normalized = {
      name: String(parsed.name || cleanDesc).trim(),
      servingUnit: String(parsed.servingUnit || "serving").trim(),
      quantity: Math.max(0.1, Number(parsed.quantity) || 1),
      calories: Math.max(0, Math.round(Number(parsed.calories) || 0)),
      proteinG: Math.max(0, Math.round((Number(parsed.proteinG) || 0) * 10) / 10),
      carbsG: Math.max(0, Math.round((Number(parsed.carbsG) || 0) * 10) / 10),
      fatG: Math.max(0, Math.round((Number(parsed.fatG) || 0) * 10) / 10),
      isFasting: Boolean(parsed.isFasting),
    };

    if (!save) {
      return NextResponse.json({ parsed: normalized, cached: false });
    }

    const foodItem = await prisma.foodItem.upsert({
      where: { name: normalized.name },
      update: {
        servingUnit: normalized.servingUnit,
        calories: normalized.calories,
        proteinG: normalized.proteinG,
        carbsG: normalized.carbsG,
        fatG: normalized.fatG,
        isFasting: normalized.isFasting,
      },
      create: {
        name: normalized.name,
        servingUnit: normalized.servingUnit,
        calories: normalized.calories,
        proteinG: normalized.proteinG,
        carbsG: normalized.carbsG,
        fatG: normalized.fatG,
        isFasting: normalized.isFasting,
      },
    });

    const logEntry = await prisma.dailyFoodLog.create({
      data: {
        date: todayDate,
        foodItemId: foodItem.id,
        quantity: normalized.quantity,
        mealSlot: slot,
      },
      include: { foodItem: true },
    });

    return NextResponse.json(
      { foodItem, logEntry, cached: false },
      { status: 201 }
    );
  } catch (err: unknown) {
    const error = err as Error;
    console.error("Error parsing food:", error);
    return NextResponse.json(
      { error: error.message || "Failed to parse food description." },
      { status: 500 }
    );
  }
}
