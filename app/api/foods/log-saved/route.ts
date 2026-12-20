import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import {
  isValidIsoDate,
  parseFiniteNumber,
  readJsonObject,
} from "@/app/lib/api-utils";
import { getLocalIsoDate } from "@/app/lib/date";
import { requireApiSession } from "@/app/lib/auth";

export async function POST(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const parsed = await readJsonObject(req);
    if (!parsed.ok) return parsed.response;

    const { foodItemId, quantity = 1, mealSlot = "lunch", date } = parsed.data;

    const id = parseInt(String(foodItemId), 10);
    if (isNaN(id) || id < 1) {
      return NextResponse.json(
        { error: "Valid foodItemId is required." },
        { status: 400 }
      );
    }

    const foodItem = await prisma.foodItem.findUnique({ where: { id } });
    if (!foodItem) {
      return NextResponse.json(
        { error: "Saved food item not found." },
        { status: 404 }
      );
    }

    const todayDate =
      typeof date === "string" && isValidIsoDate(date)
        ? date
        : getLocalIsoDate();
    const parsedQty = parseFiniteNumber(quantity, { min: 0.1, max: 50 }) ?? 1;

    // Zero AI calls: log saved FoodItem directly
    const logEntry = await prisma.dailyFoodLog.create({
      data: {
        date: todayDate,
        foodItemId: foodItem.id,
        quantity: parsedQty,
        mealSlot: String(mealSlot || "lunch").slice(0, 40),
      },
      include: { foodItem: true },
    });

    return NextResponse.json({ logEntry, foodItem }, { status: 201 });
  } catch (err: unknown) {
    console.error("Error logging saved food:", err);
    return NextResponse.json(
      { error: "Failed to log saved food." },
      { status: 500 }
    );
  }
}
