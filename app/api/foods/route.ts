import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { isPrismaNotFoundError } from "@/app/lib/api-utils";
import { getLocalIsoDate } from "@/app/lib/date";
import { requireApiSession } from "@/app/lib/auth";

export async function GET(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const { searchParams } = new URL(req.url);
    const tsomOnly = searchParams.get("tsomOnly") === "true";
    const search = (searchParams.get("search") || "").trim();
    const date = searchParams.get("date") || getLocalIsoDate();

    const [profile, foods, logs] = await Promise.all([
      prisma.userProfile.findFirst({ where: { id: 1 } }),
      prisma.foodItem.findMany({
        where: {
          ...(tsomOnly ? { isFasting: true } : {}),
          ...(search ? { name: { contains: search } } : {}),
        },
        orderBy: { name: "asc" },
      }),
      prisma.dailyFoodLog.findMany({
        where: { date },
        include: { foodItem: true },
        orderBy: { id: "desc" },
      }),
    ]);

    return NextResponse.json({
      foods,
      logs,
      tsomMode: Boolean(profile?.tsomMode),
      date,
    });
  } catch (err: unknown) {
    const error = err as Error & { digest?: string };
    if (error.digest === "NEXT_PRERENDER_INTERRUPTED") throw err;
    console.error("Error fetching foods:", error);
    return NextResponse.json(
      { error: error.message || "Failed to fetch foods." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const { searchParams } = new URL(req.url);
    const logIdParam = searchParams.get("logId");
    const idParam = searchParams.get("id");

    if (logIdParam) {
      const logId = parseInt(logIdParam, 10);
      if (isNaN(logId) || logId < 1) {
        return NextResponse.json({ error: "Invalid logId." }, { status: 400 });
      }
      await prisma.dailyFoodLog.delete({ where: { id: logId } });
      return NextResponse.json({ success: true, deletedLogId: logId });
    }

    if (idParam) {
      const id = parseInt(idParam, 10);
      if (isNaN(id) || id < 1) {
        return NextResponse.json({ error: "Invalid id." }, { status: 400 });
      }
      const existing = await prisma.foodItem.findUnique({ where: { id } });
      if (!existing) {
        return NextResponse.json({ error: "Food item not found." }, { status: 404 });
      }
      await prisma.dailyFoodLog.deleteMany({ where: { foodItemId: id } });
      await prisma.foodItem.delete({ where: { id } });
      return NextResponse.json({ success: true, deletedId: id });
    }

    return NextResponse.json(
      { error: "Provide 'logId' or 'id' query parameter." },
      { status: 400 }
    );
  } catch (err: unknown) {
    const error = err as Error & { digest?: string };
    if (error.digest === "NEXT_PRERENDER_INTERRUPTED") throw err;
    if (isPrismaNotFoundError(err)) {
      return NextResponse.json({ error: "Food entry not found." }, { status: 404 });
    }
    console.error("Error deleting food entry:", error);
    return NextResponse.json(
      { error: "Failed to delete food entry." },
      { status: 500 }
    );
  }
}
