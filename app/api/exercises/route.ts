import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { requireApiSession } from "@/app/lib/auth";
import { scoreExerciseMatch } from "@/app/lib/exercise-search";

export async function GET(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    const { searchParams } = new URL(req.url);
    const search = (searchParams.get("search") || "").trim();
    const muscle = (searchParams.get("muscle") || "").trim().toLowerCase();
    const subRegion = (searchParams.get("subRegion") || "").trim().toLowerCase();
    const equipment = (searchParams.get("equipment") || "").trim().toLowerCase();
    const category = (searchParams.get("category") || "").trim().toLowerCase();
    const limitParam = parseInt(searchParams.get("limit") || "120", 10);
    const limit = isNaN(limitParam) ? 120 : Math.min(500, Math.max(10, limitParam));

    const where = {
      ...(equipment ? { equipment } : {}),
      ...(category ? { category } : {}),
      ...(subRegion ? { subRegion } : {}),
      ...(muscle
        ? {
            OR: [
              { targetMuscle: muscle },
              { secondaryMuscles: { contains: muscle } },
            ],
          }
        : {}),
    };

    if (search) {
      const candidates = await prisma.exercise.findMany({
        where,
        orderBy: [{ targetMuscle: "asc" }, { name: "asc" }],
      });
      const ranked = candidates
        .map((ex) => ({ ex, score: scoreExerciseMatch(search, ex) }))
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((entry) => entry.ex);

      return NextResponse.json({
        exercises: ranked.slice(0, limit),
        totalCount: ranked.length,
      });
    }

    const [totalCount, exercises] = await Promise.all([
      prisma.exercise.count({ where }),
      prisma.exercise.findMany({
        where,
        orderBy: [{ targetMuscle: "asc" }, { name: "asc" }],
        take: limit,
      }),
    ]);

    return NextResponse.json({ exercises, totalCount });
  } catch (err: unknown) {
    const error = err as Error & { digest?: string };
    if (error.digest === "NEXT_PRERENDER_INTERRUPTED") throw err;
    console.error("Error searching exercises:", error);
    return NextResponse.json(
      { error: error.message || "Failed to search exercise catalog." },
      { status: 500 }
    );
  }
}
