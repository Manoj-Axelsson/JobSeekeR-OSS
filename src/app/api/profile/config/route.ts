import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/authHelper";
import { ensureV2ProfilesExist } from "@/lib/services/pipeline/seedV2";
import { exportUserConfiguration } from "@/lib/services/profilePivot";

export const dynamic = "force-dynamic";

/**
 * GET /api/profile/config
 * Exports the authenticated user's complete career profile, qualifications,
 * search tracks, and Sweden territory as a portable jobseeker-config.v1.json file.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureV2ProfilesExist(user.id);
    const config = await exportUserConfiguration(db, user.id);

    return new NextResponse(JSON.stringify(config, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="jobseeker-config.v1.json"',
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to export configuration";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
