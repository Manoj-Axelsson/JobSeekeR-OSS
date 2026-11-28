import type { PrismaClient, Prisma } from "@prisma/client";
import type { UserSearchConfigV1 } from "@/lib/schemas/userConfig";

type DbClient = PrismaClient | Prisma.TransactionClient;

export interface ProfilePivotSummary {
  pivotMode: "REPLACE" | "ADD_TRACK";
  clearedNewJobsCount: number;
  searchProfilesCount: number;
  territoryId: string;
  headline: string;
  skillsCount: number;
  qualificationsCount: number;
}

function parseJsonStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
    }
  } catch {}
  return [];
}

function mergeUniqueStrings(existing: string[], incoming: string[]): string[] {
  const map = new Map<string, string>();
  for (const val of [...existing, ...incoming]) {
    const clean = val.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!map.has(key)) map.set(key, clean);
  }
  return Array.from(map.values());
}

/**
 * Exports the authenticated user's complete profile, qualifications, search tracks,
 * and Sweden territory into a portable UserSearchConfigV1 JSON object.
 */
export async function exportUserConfiguration(
  dbClient: PrismaClient,
  userAccountId: string
): Promise<UserSearchConfigV1> {
  const [userProfile, careerProfile, searchProfiles, userTerritory] = await Promise.all([
    dbClient.userProfile.findFirst({ where: { userAccountId } }),
    dbClient.careerProfile.findFirst({ where: { userAccountId } }),
    dbClient.searchProfile.findMany({
      where: { userAccountId, isActive: true },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
      include: { territory: true },
    }),
    dbClient.searchTerritory.findFirst({ where: { userAccountId } }),
  ]);

  const territoryRecord =
    searchProfiles.find((sp) => sp.territory)?.territory || userTerritory || null;

  const skills = parseJsonStringArray(careerProfile?.skills);
  const qualifications = parseJsonStringArray(careerProfile?.qualifications);
  const currentRoles = parseJsonStringArray(careerProfile?.currentRoles);
  const languages = (userProfile?.languages || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const exportedProfiles = searchProfiles.map((sp) => ({
    name: sp.name,
    isPrimary: sp.isPrimary,
    targetOccupations: parseJsonStringArray(sp.targetOccupations),
    targetIndustries: parseJsonStringArray(sp.targetIndustries),
    mustHave: parseJsonStringArray(sp.mustHave),
    prefer: parseJsonStringArray(sp.prefer),
    niceToHave: parseJsonStringArray(sp.niceToHave),
    exclude: parseJsonStringArray(sp.exclude),
    explore: parseJsonStringArray(sp.explore),
    workModes: parseJsonStringArray(sp.workModes),
    employmentPreferences: parseJsonStringArray(sp.employmentPreferences),
    minMatchScore: sp.minMatchScore,
  }));

  return {
    schemaVersion: "1.0",
    pivotMode: "REPLACE",
    clearUnappliedFeed: true,
    triggerScan: false,
    careerProfile: {
      name: userProfile?.name || undefined,
      headline: careerProfile?.headline || userProfile?.headline || "",
      summary: careerProfile?.summary || "",
      skills,
      qualifications,
      currentRoles,
      languages,
    },
    searchProfiles: exportedProfiles,
    territory: {
      name: territoryRecord?.name || "Sweden Territory",
      countries: ["SE"],
      regions: parseJsonStringArray(territoryRecord?.regions),
      municipalities: parseJsonStringArray(territoryRecord?.municipalities),
      cities: parseJsonStringArray(territoryRecord?.cities),
      maxCommuteMinutes: territoryRecord?.maxCommuteMinutes ?? 60,
      commuteMode: territoryRecord?.commuteMode || "PUBLIC_TRANSIT",
      remotePolicy:
        (territoryRecord?.remotePolicy as UserSearchConfigV1["territory"]["remotePolicy"]) ||
        "ALLOWED",
      discoveryPolicy:
        (territoryRecord?.discoveryPolicy as UserSearchConfigV1["territory"]["discoveryPolicy"]) ||
        "SHOW_SEPARATELY",
    },
  };
}

/**
 * Atomically applies a validated UserSearchConfigV1 strictly to the authenticated userAccountId.
 * Supports complete profile replacement ("REPLACE") and optional cleanup of stale unapplied NEW jobs,
 * while strictly preserving SAVED jobs, APPLIED jobs, and Application history.
 */
export async function applyUserConfiguration(
  dbClient: PrismaClient,
  userAccountId: string,
  config: UserSearchConfigV1
): Promise<ProfilePivotSummary> {
  const executeApply = async (client: DbClient): Promise<ProfilePivotSummary> => {
    const isReplace = config.pivotMode === "REPLACE";

    // 1. Upsert user-owned SearchTerritory (Phase 1 strictly SE)
    const existingTerritory = await client.searchTerritory.findFirst({
      where: { userAccountId },
    });

    const territoryData = {
      userAccountId,
      name: config.territory.name || "Sweden Territory",
      countries: JSON.stringify(["SE"]),
      regions: JSON.stringify(config.territory.regions),
      municipalities: JSON.stringify(config.territory.municipalities),
      cities: JSON.stringify(config.territory.cities),
      maxCommuteMinutes: config.territory.maxCommuteMinutes ?? 60,
      commuteMode: config.territory.commuteMode || "PUBLIC_TRANSIT",
      remotePolicy: config.territory.remotePolicy,
      discoveryPolicy: config.territory.discoveryPolicy,
    };

    const territory = existingTerritory
      ? await client.searchTerritory.update({
          where: { id: existingTerritory.id },
          data: territoryData,
        })
      : await client.searchTerritory.create({ data: territoryData });

    // 2. Upsert CareerProfile (respects user-entered skills & qualifications; zero hardcoding)
    const existingCareer = await client.careerProfile.findFirst({
      where: { userAccountId },
    });

    const existingSkills = parseJsonStringArray(existingCareer?.skills);
    const existingQualifications = parseJsonStringArray(existingCareer?.qualifications);
    const existingCurrentRoles = parseJsonStringArray(existingCareer?.currentRoles);

    const allTrackOccupations = Array.from(
      new Set(config.searchProfiles.flatMap((sp) => sp.targetOccupations))
    );

    const finalSkills = isReplace
      ? config.careerProfile.skills
      : mergeUniqueStrings(existingSkills, config.careerProfile.skills);

    const finalQualifications = isReplace
      ? config.careerProfile.qualifications
      : mergeUniqueStrings(existingQualifications, config.careerProfile.qualifications);

    const finalCurrentRoles = isReplace
      ? config.careerProfile.currentRoles && config.careerProfile.currentRoles.length > 0
        ? config.careerProfile.currentRoles
        : allTrackOccupations
      : mergeUniqueStrings(existingCurrentRoles, config.careerProfile.currentRoles || []);

    if (existingCareer) {
      await client.careerProfile.update({
        where: { id: existingCareer.id },
        data: {
          headline: config.careerProfile.headline,
          summary: config.careerProfile.summary ?? existingCareer.summary ?? "",
          skills: JSON.stringify(finalSkills),
          qualifications: JSON.stringify(finalQualifications),
          currentRoles: JSON.stringify(finalCurrentRoles),
        },
      });
    } else {
      await client.careerProfile.create({
        data: {
          userAccountId,
          headline: config.careerProfile.headline,
          summary: config.careerProfile.summary ?? "",
          skills: JSON.stringify(finalSkills),
          experience: JSON.stringify([]),
          qualifications: JSON.stringify(finalQualifications),
          currentRoles: JSON.stringify(finalCurrentRoles),
        },
      });
    }

    // 3. Upsert UserProfile for UI & API compatibility
    const existingUserProfile = await client.userProfile.findFirst({
      where: { userAccountId },
    });

    const primaryTrack =
      config.searchProfiles.find((sp) => sp.isPrimary) || config.searchProfiles[0];
    const locationSummary =
      config.territory.cities[0] ||
      config.territory.municipalities[0] ||
      config.territory.regions[0] ||
      "Sweden";

    const existingTargetRoles = parseJsonStringArray(existingUserProfile?.targetRoles);
    const finalTargetRoles = isReplace
      ? allTrackOccupations
      : mergeUniqueStrings(existingTargetRoles, allTrackOccupations);

    const userProfileData = {
      userAccountId,
      name: config.careerProfile.name || existingUserProfile?.name || "Candidate",
      headline: config.careerProfile.headline,
      location: locationSummary,
      languages: config.careerProfile.languages.join(", "),
      targetRoles: JSON.stringify(finalTargetRoles),
      skills: JSON.stringify({ custom: finalSkills }),
      minMatchScore: primaryTrack?.minMatchScore ?? 40,
    };

    if (existingUserProfile) {
      await client.userProfile.update({
        where: { id: existingUserProfile.id },
        data: userProfileData,
      });
    } else {
      await client.userProfile.create({
        data: {
          ...userProfileData,
          excludedCompanies: JSON.stringify([]),
        },
      });
    }

    // 4. Replace or append SearchProfiles
    if (isReplace) {
      await client.searchProfile.deleteMany({
        where: { userAccountId },
      });
    } else if (config.searchProfiles.some((sp) => sp.isPrimary)) {
      await client.searchProfile.updateMany({
        where: { userAccountId },
        data: { isPrimary: false },
      });
    }

    let createdCount = 0;
    for (let i = 0; i < config.searchProfiles.length; i++) {
      const sp = config.searchProfiles[i];
      await client.searchProfile.create({
        data: {
          userAccountId,
          name: sp.name,
          isPrimary: Boolean(sp.isPrimary ?? i === 0),
          isActive: true,
          targetOccupations: JSON.stringify(sp.targetOccupations),
          targetIndustries: JSON.stringify(sp.targetIndustries || []),
          workModes: JSON.stringify(sp.workModes || ["HYBRID", "REMOTE", "ON_SITE"]),
          employmentPreferences: JSON.stringify(
            sp.employmentPreferences || ["FULL_TIME", "CONTRACT"]
          ),
          minMatchScore: sp.minMatchScore ?? 40,
          mustHave: JSON.stringify(sp.mustHave || []),
          prefer: JSON.stringify(sp.prefer || []),
          niceToHave: JSON.stringify(sp.niceToHave || []),
          exclude: JSON.stringify(sp.exclude || []),
          explore: JSON.stringify(sp.explore || []),
          territoryId: territory.id,
        },
      });
      createdCount++;
    }

    // 5. Clear ONLY unapplied NEW feed items when requested (SAVED, APPLIED & Applications preserved)
    let clearedNewJobsCount = 0;
    if (config.clearUnappliedFeed) {
      const clearRes = await client.jobAd.deleteMany({
        where: {
          userAccountId,
          status: "NEW",
          applications: { none: {} },
        },
      });
      clearedNewJobsCount = clearRes.count ?? 0;
    }

    return {
      pivotMode: config.pivotMode,
      clearedNewJobsCount,
      searchProfilesCount: createdCount,
      territoryId: territory.id,
      headline: config.careerProfile.headline,
      skillsCount: finalSkills.length,
      qualificationsCount: finalQualifications.length,
    };
  };

  if ("$transaction" in dbClient && typeof dbClient.$transaction === "function") {
    return await dbClient.$transaction(async (tx: Prisma.TransactionClient) => executeApply(tx));
  }
  return await executeApply(dbClient);
}
