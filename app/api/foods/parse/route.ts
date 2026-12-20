import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { prisma } from "@/app/lib/prisma";
import { getGeminiModel } from "@/app/lib/gemini";
import {
  isValidIsoDate,
  parseFiniteNumber,
  readJsonObject,
} from "@/app/lib/api-utils";
import { getLocalIsoDate } from "@/app/lib/date";
import { requireApiSession } from "@/app/lib/auth";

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
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const parsedBody = await readJsonObject(req);
    if (!parsedBody.ok) return parsedBody.response;

    const {
      description,
      mealSlot,
      date,
      save = true,
      parsedOverride,
    } = parsedBody.data as Record<string, unknown>;
    const todayDate =
      typeof date === "string" && isValidIsoDate(date)
        ? date
        : getLocalIsoDate();
    const slot = String(mealSlot || "lunch").slice(0, 40);

    if (parsedOverride && typeof parsedOverride === "object") {
      const po = parsedOverride as Record<string, unknown>;
      const foodName = String(po.name || "").trim().slice(0, 120);
      if (!foodName) {
        return NextResponse.json(
          { error: "Food name is required." },
          { status: 400 }
        );
      }
      const cal = parseFiniteNumber(po.calories, { min: 0, max: 10000 }) ?? 0;
      const prot = parseFiniteNumber(po.proteinG, { min: 0, max: 1000 }) ?? 0;
      const carbs = parseFiniteNumber(po.carbsG, { min: 0, max: 1000 }) ?? 0;
      const fat = parseFiniteNumber(po.fatG, { min: 0, max: 1000 }) ?? 0;
      const qty = parseFiniteNumber(po.quantity, { min: 0.1, max: 50 }) ?? 1;

      const foodItem = await prisma.foodItem.upsert({
        where: { name: foodName },
        update: {
          servingUnit: String(po.servingUnit || "serving").slice(0, 60),
          calories: cal,
          proteinG: prot,
          carbsG: carbs,
          fatG: fat,
          isFasting: Boolean(po.isFasting),
        },
        create: {
          name: foodName,
          servingUnit: String(po.servingUnit || "serving").slice(0, 60),
          calories: cal,
          proteinG: prot,
          carbsG: carbs,
          fatG: fat,
          isFasting: Boolean(po.isFasting),
        },
      });

      const logEntry = await prisma.dailyFoodLog.create({
        data: {
          date: todayDate,
          foodItemId: foodItem.id,
          quantity: qty,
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
      model: getGeminiModel(),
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
