import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { parseFiniteNumber, readJsonObject } from "@/app/lib/api-utils";
import { requireApiSession } from "@/app/lib/auth";

export async function GET(req: NextRequest) {
  const unauth = requireApiSession(req);
  if (unauth) return unauth;
  try {
    let profile = await prisma.userProfile.findFirst({ where: { id: 1 } });
    if (!profile) {
      profile = await prisma.userProfile.create({
        data: {
          id: 1,
          weightKg: 0,
          heightCm: 0,
          targetWeightKg: null,
          trainingDirective: null,
          dailyCalorieTarget: null,
          dailyProteinTarget: null,
          tsomMode: false,
        },
      });
    }
    return NextResponse.json({ profile });
  } catch (err: unknown) {
    console.error("Error fetching profile:", err);
    return NextResponse.json(
      { error: "Failed to fetch profile." },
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

    const {
      weightKg,
      heightCm,
      targetWeightKg,
      trainingDirective,
      dailyCalorieTarget,
      dailyProteinTarget,
      tsomMode,
    } = parsed.data;

    let safeWeight: number | undefined;
    if (weightKg !== undefined) {
      const val = parseFiniteNumber(weightKg, { min: 0, max: 500 });
      if (val === null) {
        return NextResponse.json(
          { error: "weightKg must be between 0 and 500." },
          { status: 400 }
        );
      }
      safeWeight = val;
    }

    let safeHeight: number | undefined;
    if (heightCm !== undefined) {
      const val = parseFiniteNumber(heightCm, { min: 0, max: 300 });
      if (val === null) {
        return NextResponse.json(
          { error: "heightCm must be between 0 and 300." },
          { status: 400 }
        );
      }
      safeHeight = val;
    }

    let safeTargetWeight: number | null | undefined;
    if (targetWeightKg !== undefined) {
      if (targetWeightKg === null || targetWeightKg === "") {
        safeTargetWeight = null;
      } else {
        const val = parseFiniteNumber(targetWeightKg, { min: 1, max: 500 });
        if (val === null) {
          return NextResponse.json(
            { error: "targetWeightKg must be between 1 and 500." },
            { status: 400 }
          );
        }
        safeTargetWeight = val;
      }
    }

    let safeCalories: number | null | undefined;
    if (dailyCalorieTarget !== undefined) {
      if (dailyCalorieTarget === null || dailyCalorieTarget === "") {
        safeCalories = null;
      } else {
        const val = parseFiniteNumber(dailyCalorieTarget, { min: 0, max: 20000 });
        if (val === null) {
          return NextResponse.json(
            { error: "dailyCalorieTarget must be between 0 and 20000." },
            { status: 400 }
          );
        }
        safeCalories = Math.round(val);
      }
    }

    let safeProtein: number | null | undefined;
    if (dailyProteinTarget !== undefined) {
      if (dailyProteinTarget === null || dailyProteinTarget === "") {
        safeProtein = null;
      } else {
        const val = parseFiniteNumber(dailyProteinTarget, { min: 0, max: 1000 });
        if (val === null) {
          return NextResponse.json(
            { error: "dailyProteinTarget must be between 0 and 1000." },
            { status: 400 }
          );
        }
        safeProtein = Math.round(val);
      }
    }

    const profile = await prisma.userProfile.upsert({
      where: { id: 1 },
      update: {
        ...(safeWeight !== undefined && { weightKg: safeWeight }),
        ...(safeHeight !== undefined && { heightCm: safeHeight }),
        ...(safeTargetWeight !== undefined && { targetWeightKg: safeTargetWeight }),
        ...(trainingDirective !== undefined && {
          trainingDirective: trainingDirective
            ? String(trainingDirective).slice(0, 2000)
            : null,
        }),
        ...(safeCalories !== undefined && { dailyCalorieTarget: safeCalories }),
        ...(safeProtein !== undefined && { dailyProteinTarget: safeProtein }),
        ...(tsomMode !== undefined && { tsomMode: Boolean(tsomMode) }),
      },
      create: {
        id: 1,
        weightKg: safeWeight ?? 0,
        heightCm: safeHeight ?? 0,
        targetWeightKg: safeTargetWeight ?? null,
        trainingDirective: trainingDirective
          ? String(trainingDirective).slice(0, 2000)
          : null,
        dailyCalorieTarget: safeCalories ?? null,
        dailyProteinTarget: safeProtein ?? null,
        tsomMode: Boolean(tsomMode || false),
      },
    });

    return NextResponse.json({ profile });
  } catch (err: unknown) {
    console.error("Error updating profile:", err);
    return NextResponse.json(
      { error: "Failed to update profile." },
      { status: 500 }
    );
  }
}
