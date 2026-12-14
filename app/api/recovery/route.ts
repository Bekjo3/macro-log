import { NextRequest, NextResponse } from "next/server";
import { calculateMuscleRecovery } from "@/app/lib/recovery";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const dateParam = searchParams.get("date");
    const refDate = dateParam ? new Date(`${dateParam}T23:59:59Z`) : new Date();
    const result = await calculateMuscleRecovery(
      isNaN(refDate.getTime()) ? new Date() : refDate
    );
    return NextResponse.json(result);
  } catch (err: unknown) {
    const error = err as Error & { digest?: string };
    if (error.digest === "NEXT_PRERENDER_INTERRUPTED") throw err;
    console.error("Error computing recovery:", error);
    return NextResponse.json(
      { error: error.message || "Failed to calculate muscle recovery." },
      { status: 500 }
    );
  }
}
