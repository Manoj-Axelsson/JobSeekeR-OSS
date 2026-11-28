import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/authHelper";
import { validateUserSearchConfig } from "@/lib/schemas/userConfig";
import { applyUserConfiguration } from "@/lib/services/profilePivot";
import { runUserScopedScrape } from "@/lib/services/userScrapeService";

export const dynamic = "force-dynamic";

const MAX_CONFIG_BYTES = 1024 * 1024; // 1 MB safety limit

/**
 * POST /api/profile/config/import
 * Imports a user-supplied JSON configuration (multipart file or JSON body),
 * validates Sweden Phase 1 constraints and user-entered qualifications/skills,
 * atomically updates only the authenticated user's records, and optionally triggers a fresh search.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const contentType = req.headers.get("content-type") || "";
    let rawPayload: unknown;
    let overridePivotMode: string | null = null;
    let overrideClearFeed: string | null = null;
    let overrideTriggerScan: string | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      overridePivotMode = formData.get("pivotMode") as string | null;
      overrideClearFeed = formData.get("clearUnappliedFeed") as string | null;
      overrideTriggerScan = formData.get("triggerScan") as string | null;

      if (!file) {
        return NextResponse.json(
          { success: false, error: "Configuration JSON file is required." },
          { status: 400 }
        );
      }
      if (file.size > MAX_CONFIG_BYTES) {
        return NextResponse.json(
          { success: false, error: "Configuration file exceeds 1 MB maximum size." },
          { status: 400 }
        );
      }

      const rawText = await file.text();
      try {
        rawPayload = JSON.parse(rawText);
      } catch {
        return NextResponse.json(
          { success: false, error: "Uploaded configuration file is not valid JSON." },
          { status: 400 }
        );
      }
    } else {
      try {
        rawPayload = await req.json();
      } catch {
        return NextResponse.json(
          { success: false, error: "Request body is not valid JSON." },
          { status: 400 }
        );
      }
    }

    if (rawPayload && typeof rawPayload === "object" && !Array.isArray(rawPayload)) {
      const mutable = rawPayload as Record<string, unknown>;
      if (overridePivotMode === "REPLACE" || overridePivotMode === "ADD_TRACK") {
        mutable.pivotMode = overridePivotMode;
      }
      if (overrideClearFeed === "true" || overrideClearFeed === "false") {
        mutable.clearUnappliedFeed = overrideClearFeed === "true";
      }
      if (overrideTriggerScan === "true" || overrideTriggerScan === "false") {
        mutable.triggerScan = overrideTriggerScan === "true";
      }
    }

    const validation = validateUserSearchConfig(rawPayload);
    if (!validation.valid) {
      return NextResponse.json(
        {
          success: false,
          error: "Configuration validation failed.",
          details: validation.errors,
        },
        { status: 400 }
      );
    }

    const pivotSummary = await applyUserConfiguration(db, user.id, validation.data);

    let scanResult = null;
    if (validation.data.triggerScan) {
      scanResult = await runUserScopedScrape(user.id);
    }

    return NextResponse.json({
      success: true,
      pivotSummary,
      scanResult,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to import configuration";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
