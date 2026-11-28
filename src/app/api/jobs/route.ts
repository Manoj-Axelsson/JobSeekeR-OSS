import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/authHelper";
import { computeCanonicalHash, normalizeUrl } from "@/lib/services/identity";

export const dynamic = "force-dynamic";

/**
 * GET /api/jobs
 * Returns a list of jobs for the authenticated user sorted by matchScore (desc) and publishedAt (desc).
 * Enforces API Guarantee: One canonical job identity = one returned feed entity.
 */
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const search = searchParams.get("search");

    const where: Prisma.JobAdWhereInput = {
      OR: [{ userAccountId: user.id }, { userAccount: { email: user.email } }],
    };

    if (status && status !== "ALL") where.status = status;
    if (search) {
      where.AND = [
        {
          OR: [
            { title: { contains: search } },
            { company: { contains: search } },
            { location: { contains: search } },
          ],
        },
      ];
    }

    const jobs = await db.jobAd.findMany({
      where,
      orderBy: [{ matchScore: "desc" }, { publishedAt: "desc" }],
      include: {
        applications: true,
        profileEvaluations: { include: { searchProfile: true } },
      },
    });

    const deduplicatedMap = new Map<string, (typeof jobs)[0]>();
    for (const j of jobs) {
      const canonicalKey =
        j.canonicalHash ||
        (j.canonicalUrl ? normalizeUrl(j.canonicalUrl) : null) ||
        computeCanonicalHash(j.company, j.title, j.location);
      const existing = deduplicatedMap.get(canonicalKey);
      if (!existing) {
        deduplicatedMap.set(canonicalKey, j);
      } else {
        const isCurrentOwned =
          j.userAccountId === user.id ||
          j.applications.length > 0 ||
          (j.status !== "NEW" && existing.status === "NEW");
        if (isCurrentOwned) deduplicatedMap.set(canonicalKey, j);
      }
    }

    return NextResponse.json({ success: true, jobs: Array.from(deduplicatedMap.values()) });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load jobs";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

/**
 * PATCH /api/jobs
 * Updates job status for authenticated user.
 */
export async function PATCH(request: Request) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { id, status, notes } = body;

    const existingJob = await db.jobAd.findFirst({
      where: { id, OR: [{ userAccountId: user.id }] },
    });

    if (!existingJob) {
      return NextResponse.json(
        { success: false, error: "Job not found or unauthorized" },
        { status: 404 }
      );
    }

    if (status === "DISCARDED") {
      await db.jobAd.delete({ where: { id: existingJob.id } });
      return NextResponse.json({
        success: true,
        deleted: true,
        message: "Job permanently deleted from database.",
      });
    }

    const updatedJob = await db.jobAd.update({
      where: { id: existingJob.id },
      data: { status, userAccountId: user.id },
    });

    if (status === "APPLIED") {
      const now = new Date();
      const monthlyTag = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      const existingApp = await db.application.findFirst({
        where: { jobId: existingJob.id, userAccountId: user.id },
      });

      if (!existingApp) {
        const latestCv = db.userDocument?.findFirst
          ? await db.userDocument.findFirst({
              where: { userAccountId: user.id, fileType: { in: ["PIVOT_CV", "CV"] } },
              orderBy: { uploadedAt: "desc" },
            })
          : null;
        await db.application.create({
          data: {
            userAccountId: user.id,
            jobId: existingJob.id,
            status: "APPLIED",
            appliedAt: now,
            resumeVersion: latestCv?.filename || "Primary CV",
            notes: notes || "Applied via job portal",
            monthlyTag,
          },
        });
      } else {
        await db.application.update({
          where: { id: existingApp.id },
          data: {
            userAccountId: user.id,
            status: "APPLIED",
            appliedAt: now,
            notes: notes || existingApp.notes || "Applied via job portal",
          },
        });
      }
    } else if (status === "NEW" || status === "SAVED") {
      await db.application.deleteMany({
        where: { jobId: existingJob.id, userAccountId: user.id },
      });
    }

    return NextResponse.json({ success: true, job: updatedJob });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to update job";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

/**
 * DELETE /api/jobs
 */
export async function DELETE(request: Request) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id)
      return NextResponse.json({ success: false, error: "Job ID required" }, { status: 400 });

    const existingJob = await db.jobAd.findFirst({
      where: { id, OR: [{ userAccountId: user.id }] },
    });

    if (!existingJob)
      return NextResponse.json(
        { success: false, error: "Job not found or unauthorized" },
        { status: 404 }
      );

    await db.jobAd.delete({ where: { id: existingJob.id } });
    return NextResponse.json({ success: true, message: "Job permanently deleted from database." });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to delete job";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
