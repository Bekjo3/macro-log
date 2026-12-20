import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { isPrismaNotFoundError, readJsonObject } from "@/app/lib/api-utils";
import { requireApiSession } from "@/app/lib/auth";

export async function GET(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const goals = await prisma.trainingGoal.findMany({
      orderBy: [{ isActive: "desc" }, { id: "asc" }],
    });
    return NextResponse.json({ goals });
  } catch (err: unknown) {
    console.error("Error fetching goals:", err);
    return NextResponse.json(
      { error: "Failed to fetch training goals." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const parsed = await readJsonObject(req);
    if (!parsed.ok) return parsed.response;
    const { category, title, targetMetric, currentFocus } = parsed.data;

    if (!title || !String(title).trim()) {
      return NextResponse.json(
        { error: "Goal title is required." },
        { status: 400 }
      );
    }

    const goal = await prisma.trainingGoal.create({
      data: {
        category: String(category || "general").trim().toLowerCase().slice(0, 50),
        title: String(title).trim().slice(0, 200),
        targetMetric: targetMetric ? String(targetMetric).trim().slice(0, 200) : null,
        currentFocus: currentFocus ? String(currentFocus).trim().slice(0, 500) : null,
        isActive: true,
      },
    });

    return NextResponse.json({ goal }, { status: 201 });
  } catch (err: unknown) {
    console.error("Error creating goal:", err);
    return NextResponse.json(
      { error: "Failed to create goal." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const parsed = await readJsonObject(req);
    if (!parsed.ok) return parsed.response;
    const id = parseInt(String(parsed.data.id), 10);
    if (isNaN(id) || id < 1) {
      return NextResponse.json({ error: "Valid goal ID is required." }, { status: 400 });
    }

    const { title, category, targetMetric, currentFocus, isActive } = parsed.data;

    const goal = await prisma.trainingGoal.update({
      where: { id },
      data: {
        ...(title !== undefined && { title: String(title).trim().slice(0, 200) }),
        ...(category !== undefined && {
          category: String(category).trim().toLowerCase().slice(0, 50),
        }),
        ...(targetMetric !== undefined && {
          targetMetric: targetMetric ? String(targetMetric).trim().slice(0, 200) : null,
        }),
        ...(currentFocus !== undefined && {
          currentFocus: currentFocus ? String(currentFocus).trim().slice(0, 500) : null,
        }),
        ...(isActive !== undefined && { isActive: Boolean(isActive) }),
      },
    });

    return NextResponse.json({ goal });
  } catch (err: unknown) {
    if (isPrismaNotFoundError(err)) {
      return NextResponse.json({ error: "Training goal not found." }, { status: 404 });
    }
    console.error("Error updating goal:", err);
    return NextResponse.json(
      { error: "Failed to update goal." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const idParam = req.nextUrl.searchParams.get("id");
    const id = idParam ? parseInt(idParam, 10) : NaN;
    if (isNaN(id) || id < 1) {
      return NextResponse.json({ error: "Valid goal id is required." }, { status: 400 });
    }

    await prisma.trainingGoal.delete({ where: { id } });
    return NextResponse.json({ success: true, deletedId: id });
  } catch (err: unknown) {
    if (isPrismaNotFoundError(err)) {
      return NextResponse.json({ error: "Training goal not found." }, { status: 404 });
    }
    console.error("Error deleting goal:", err);
    return NextResponse.json(
      { error: "Failed to delete goal." },
      { status: 500 }
    );
  }
}
