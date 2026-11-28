import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ensureV2ProfilesExist } from "@/lib/services/pipeline/seedV2";
import { getAuthenticatedUser } from "@/lib/authHelper";
import { runUserScopedScrape } from "@/lib/services/userScrapeService";

export const dynamic = "force-dynamic";

type AuthResult =
  | { authorized: true; mode: "cron" }
  | { authorized: true; mode: "manual"; userId: string }
  | { authorized: false; response: NextResponse };

async function verifyScraperAuthorization(req: NextRequest): Promise<AuthResult> {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization");
  const manualHeader = req.headers.get("x-jobseeker-trigger");

  // Path 1: Scheduled Vercel Cron call with Bearer Token
  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    return { authorized: true, mode: "cron" };
  }

  // Path 2: Manual UI call with Session Auth (strictly scoped to signed-in user)
  if (manualHeader === "manual") {
    const user = await getAuthenticatedUser(req);
    if (user) {
      return { authorized: true, mode: "manual", userId: user.id };
    }
  }

  // Fail closed: Return 401 Unauthorized for invalid/missing bearer token or unauthenticated session
  return {
    authorized: false,
    response: NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 }),
  };
}

export async function GET(req: NextRequest) {
  const auth = await verifyScraperAuthorization(req);
  if (!auth.authorized) return auth.response;
  if (auth.mode === "manual") {
    return handleUserScrape(auth.userId);
  }
  return handleScheduledCronScrape();
}

export async function POST(req: NextRequest) {
  const auth = await verifyScraperAuthorization(req);
  if (!auth.authorized) return auth.response;
  if (auth.mode === "manual") {
    return handleUserScrape(auth.userId);
  }
  return handleScheduledCronScrape();
}

async function handleUserScrape(userAccountId: string) {
  const startTime = new Date();
  try {
    const summary = await runUserScopedScrape(userAccountId);

    const scanLog = await db.scanLog.create({
      data: {
        scannedAt: startTime,
        totalFound: summary.totalFound,
        totalMatched: summary.totalMatched,
        newAdded: summary.newAdded,
        status: "SUCCESS",
        message:
          summary.message ||
          `User-scoped scan (${summary.activeProfilesCount} active profiles): ${summary.totalFound} found, ${summary.totalMatched} matched (${summary.newAdded} new added).`,
      },
    });

    return NextResponse.json({
      ...summary,
      scanLog,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to execute user scan";
    console.error("Scrape error:", error);

    await db.scanLog.create({
      data: {
        scannedAt: startTime,
        totalFound: 0,
        totalMatched: 0,
        newAdded: 0,
        status: "ERROR",
        message,
      },
    });

    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

async function handleScheduledCronScrape() {
  const startTime = new Date();
  let totalFound = 0;
  let totalMatched = 0;
  let newAdded = 0;
  let expiredCount = 0;
  let usersScanned = 0;

  try {
    const activeProfiles = await db.searchProfile.findMany({
      where: { isActive: true },
      include: { territory: true },
    });

    const userIds = Array.from(
      new Set(
        activeProfiles
          .map((sp) => sp.userAccountId)
          .filter((id): id is string => typeof id === "string" && id.length > 0)
      )
    );

    if (userIds.length === 0) {
      await ensureV2ProfilesExist();
    }

    for (const uid of userIds) {
      const summary = await runUserScopedScrape(uid);
      totalFound += summary.totalFound;
      totalMatched += summary.totalMatched;
      newAdded += summary.newAdded;
      expiredCount += summary.expiredCount;
      usersScanned++;
    }

    const scanLog = await db.scanLog.create({
      data: {
        scannedAt: startTime,
        totalFound,
        totalMatched,
        newAdded,
        status: "SUCCESS",
        message: `Scheduled Sweden scan across ${usersScanned} user accounts: ${totalFound} found, ${totalMatched} matched (${newAdded} new added).`,
      },
    });

    return NextResponse.json({
      success: true,
      scannedAt: startTime,
      usersScanned,
      totalFound,
      totalMatched,
      newAdded,
      expiredCount,
      activeProfilesCount: activeProfiles.length,
      scanLog,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to execute scheduled scan";
    console.error("Cron scrape error:", error);

    await db.scanLog.create({
      data: {
        scannedAt: startTime,
        totalFound,
        totalMatched,
        newAdded,
        status: "ERROR",
        message,
      },
    });

    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
