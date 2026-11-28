import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/authHelper";
import { generateCvPivot } from "@/intelligence/pivot/cvPivotEngine";
import { applyUserConfiguration } from "@/lib/services/profilePivot";
import { runUserScopedScrape } from "@/lib/services/userScrapeService";

export const dynamic = "force-dynamic";

function parseJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
    }
  } catch {}
  return [];
}

/**
 * POST /api/profile/pivot-cv
 * Converts an uploaded CV or source background into an evidence-based target CV,
 * optionally saving it as a PIVOT_CV document and/or activating the new Sweden search config immediately.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const {
      targetRole,
      targetFocus = "",
      targetIndustries = [],
      targetOccupations = [],
      userDeclaredTools = [],
      userDeclaredQualifications = [],
      sourceCvText,
      territory,
      language = "en",
      useAiRefinement = true,
      saveAsDocument = false,
      applyAndSearch = false,
    } = body;

    if (!targetRole || typeof targetRole !== "string" || !targetRole.trim()) {
      return NextResponse.json(
        { success: false, error: "targetRole is required." },
        { status: 400 }
      );
    }

    const [userProfile, careerProfile, latestCv] = await Promise.all([
      db.userProfile.findFirst({ where: { userAccountId: user.id } }),
      db.careerProfile.findFirst({ where: { userAccountId: user.id } }),
      db.userDocument.findFirst({
        where: { userAccountId: user.id, fileType: { in: ["CV", "PIVOT_CV"] } },
        orderBy: { uploadedAt: "desc" },
      }),
    ]);

    const resolvedSourceText =
      typeof sourceCvText === "string" && sourceCvText.trim().length > 0
        ? sourceCvText.trim()
        : latestCv?.extractedText || "";

    let parsedExp: Array<{ title: string; company?: string; years?: number; description?: string }> = [];
    if (careerProfile?.experience) {
      try {
        const rawExp = JSON.parse(careerProfile.experience);
        if (Array.isArray(rawExp)) parsedExp = rawExp;
      } catch {}
    }

    const existingSkills = parseJsonArray(careerProfile?.skills);
    const languages = (userProfile?.languages || "")
      .split(",")
      .map((l) => l.trim())
      .filter(Boolean);

    const pivotResult = await generateCvPivot({
      candidateName: userProfile?.name || user.name || "Candidate",
      sourceCvText: resolvedSourceText,
      currentHeadline: careerProfile?.headline || userProfile?.headline || "",
      currentSkills: existingSkills,
      currentExperience: parsedExp,
      targetRole: targetRole.trim(),
      targetFocus: typeof targetFocus === "string" ? targetFocus.trim() : "",
      targetIndustries: Array.isArray(targetIndustries) ? targetIndustries : [],
      targetOccupations: Array.isArray(targetOccupations) ? targetOccupations : [],
      userDeclaredTools: Array.isArray(userDeclaredTools) ? userDeclaredTools : [],
      userDeclaredQualifications: Array.isArray(userDeclaredQualifications)
        ? userDeclaredQualifications
        : [],
      languages,
      territory: territory && typeof territory === "object" ? territory : undefined,
      language: language === "sv" ? "sv" : "en",
      useAiRefinement: Boolean(useAiRefinement),
    });

    let savedDocument = null;
    if (saveAsDocument || applyAndSearch) {
      const safeSlug = targetRole
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      savedDocument = await db.userDocument.create({
        data: {
          userAccountId: user.id,
          filename: `${safeSlug || "pivot"}-cv.md`,
          fileType: "PIVOT_CV",
          extractedText: pivotResult.markdownCv,
          extractedSkills: JSON.stringify(
            Array.from(
              new Set([
                ...pivotResult.declaredTools,
                ...pivotResult.declaredQualifications,
              ])
            )
          ),
        },
      });
    }

    let pivotSummary = null;
    let scanResult = null;
    if (applyAndSearch) {
      pivotSummary = await applyUserConfiguration(db, user.id, {
        ...pivotResult.suggestedSearchConfig,
        pivotMode: "REPLACE",
        clearUnappliedFeed: true,
      });
      scanResult = await runUserScopedScrape(user.id);
    }

    return NextResponse.json({
      success: true,
      pivot: pivotResult,
      savedDocument,
      pivotSummary,
      scanResult,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to generate CV pivot";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
