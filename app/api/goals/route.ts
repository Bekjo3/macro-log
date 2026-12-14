import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";

export async function GET() {
  try {
    const goals = await prisma.trainingGoal.findMany({
      orderBy: [{ isActive: "desc" }, { id: "asc" }],
    });
    return NextResponse.json({ goals });
  } catch (err: unknown) {
    const error = err as Error;
    console.error("Error fetching goals:", error);
    return NextResponse.json(
      { error: error.message || "Failed to fetch training goals." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { category, title, targetMetric, currentFocus } = body;

    if (!title || !String(title).trim()) {
      return NextResponse.json(
        { error: "Goal title is required." },
        { status: 400 }
      );
    }

    const goal = await prisma.trainingGoal.create({
      data: {
        category: String(category || "general").toLowerCase(),
        title: String(title).trim(),
        targetMetric: targetMetric ? String(targetMetric).trim() : null,
        currentFocus: currentFocus ? String(currentFocus).trim() : null,
        isActive: true,
      },
    });

    return NextResponse.json({ goal }, { status: 201 });
  } catch (err: unknown) {
    const error = err as Error;
    console.error("Error creating goal:", error);
    return NextResponse.json(
      { error: error.message || "Failed to create goal." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const id = parseInt(String(body.id), 10);
    if (isNaN(id)) {
      return NextResponse.json({ error: "Valid goal ID is required." }, { status: 400 });
    }

    const goal = await prisma.trainingGoal.update({
      where: { id },
      data: {
        ...(body.title !== undefined && { title: String(body.title).trim() }),
        ...(body.category !== undefined && {
          category: String(body.category).toLowerCase(),
        }),
        ...(body.targetMetric !== undefined && {
          targetMetric: body.targetMetric ? String(body.targetMetric).trim() : null,
        }),
        ...(body.currentFocus !== undefined && {
          currentFocus: body.currentFocus ? String(body.currentFocus).trim() : null,
        }),
        ...(body.isActive !== undefined && { isActive: Boolean(body.isActive) }),
      },
    });

    return NextResponse.json({ goal });
  } catch (err: unknown) {
    const error = err as Error;
    console.error("Error updating goal:", error);
    return NextResponse.json(
      { error: error.message || "Failed to update goal." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const idParam = req.nextUrl.searchParams.get("id");
    const id = idParam ? parseInt(idParam, 10) : NaN;
    if (isNaN(id)) {
      return NextResponse.json({ error: "Valid goal id is required." }, { status: 400 });
    }

    await prisma.trainingGoal.delete({ where: { id } });
    return NextResponse.json({ success: true, deletedId: id });
  } catch (err: unknown) {
    const error = err as Error;
    console.error("Error deleting goal:", error);
    return NextResponse.json(
      { error: error.message || "Failed to delete goal." },
      { status: 500 }
    );
  }
}
