import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { foodItemId, quantity = 1, mealSlot = "lunch", date } = body;

    const id = parseInt(String(foodItemId), 10);
    if (isNaN(id)) {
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

    const todayDate = date || new Date().toISOString().slice(0, 10);
    const parsedQty = Math.max(0.1, Number(quantity) || 1);

    // Zero AI calls: log saved FoodItem directly
    const logEntry = await prisma.dailyFoodLog.create({
      data: {
        date: todayDate,
        foodItemId: foodItem.id,
        quantity: parsedQty,
        mealSlot: String(mealSlot || "lunch"),
      },
      include: { foodItem: true },
    });

    return NextResponse.json({ logEntry, foodItem }, { status: 201 });
  } catch (err: unknown) {
    const error = err as Error;
    console.error("Error logging saved food:", error);
    return NextResponse.json(
      { error: error.message || "Failed to log saved food." },
      { status: 500 }
    );
  }
}
