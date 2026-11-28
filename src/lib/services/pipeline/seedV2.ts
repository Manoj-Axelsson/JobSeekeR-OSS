import { db } from "@/lib/db";

/**
 * Migration & Initialization Helper:
 * Safely initializes user-scoped V2 CareerProfile, SearchProfile, and SearchTerritory
 * without seeding any hardcoded profession, skills, qualifications, or local city assumptions.
 */
export async function ensureV2ProfilesExist(userAccountId?: string) {
  try {
    // 1. Check if a CareerProfile already exists for this user account (or main fallback)
    let careerProfile = await db.careerProfile.findFirst({
      where: userAccountId ? { userAccountId } : { id: "career_main" },
    });

    if (!careerProfile && userAccountId) {
      // Controlled one-time adoption of unassigned legacy career_main record
      const legacyCareer = await db.careerProfile.findFirst({
        where: { id: "career_main", userAccountId: null },
      });
      if (legacyCareer) {
        careerProfile = await db.careerProfile.update({
          where: { id: "career_main" },
          data: { userAccountId },
        });
      }
    }

    if (!careerProfile) {
      // Preserve any existing UserProfile data for this account without inventing defaults
      const oldProfile = userAccountId
        ? await db.userProfile.findFirst({
            where: { userAccountId },
          })
        : null;

      let parsedSkills: string[] = [];
      let parsedRoles: string[] = [];

      if (oldProfile) {
        try {
          if (oldProfile.targetRoles) {
            const rawRoles = JSON.parse(oldProfile.targetRoles);
            if (Array.isArray(rawRoles)) {
              parsedRoles = rawRoles.filter((r): r is string => typeof r === "string" && r.trim().length > 0);
            }
          }
        } catch {}

        try {
          if (oldProfile.skills) {
            const rawSkills = JSON.parse(oldProfile.skills);
            if (Array.isArray(rawSkills)) {
              parsedSkills = rawSkills.filter((s): s is string => typeof s === "string" && s.trim().length > 0);
            } else if (rawSkills && typeof rawSkills === "object") {
              parsedSkills = (Object.values(rawSkills).flat() as unknown[]).filter(
                (s): s is string => typeof s === "string" && s.trim().length > 0
              );
            }
          }
        } catch {}
      }

      careerProfile = await db.careerProfile.create({
        data: {
          id: userAccountId ? undefined : "career_main",
          userAccountId: userAccountId || null,
          headline: oldProfile?.headline || "",
          summary: "",
          skills: JSON.stringify(Array.from(new Set(parsedSkills))),
          experience: JSON.stringify([]),
          qualifications: JSON.stringify([]),
          currentRoles: JSON.stringify(Array.from(new Set(parsedRoles))),
        },
      });
    }

    // 2. Find or create user-owned SearchTerritory (Phase 1 scoped to Sweden "SE")
    let territory = await db.searchTerritory.findFirst({
      where: userAccountId ? { userAccountId } : { userAccountId: null },
    });

    if (!territory) {
      territory = await db.searchTerritory.create({
        data: {
          userAccountId: userAccountId || null,
          name: "Sweden Territory",
          countries: JSON.stringify(["SE"]),
          regions: JSON.stringify([]),
          municipalities: JSON.stringify([]),
          cities: JSON.stringify([]),
          maxCommuteMinutes: 60,
          commuteMode: "PUBLIC_TRANSIT",
          remotePolicy: "ALLOWED",
          discoveryPolicy: "SHOW_SEPARATELY",
        },
      });
    }

    // 3. Check if SearchProfiles exist for this account
    const existingSearchProfiles = await db.searchProfile.findMany({
      where: userAccountId ? { userAccountId } : { userAccountId: null },
    });

    if (existingSearchProfiles.length === 0) {
      let adoptedCount = 0;
      if (userAccountId) {
        // Controlled one-time adoption of pre-existing unassigned legacy tracks if any
        const legacyTracks = await db.searchProfile.findMany({
          where: {
            userAccountId: null,
            name: { in: ["Software & Systems Track", "Industrial & Automation Track"] },
          },
        });
        if (legacyTracks.length > 0) {
          await db.searchProfile.updateMany({
            where: { id: { in: legacyTracks.map((t) => t.id) } },
            data: { userAccountId },
          });
          adoptedCount = legacyTracks.length;
        }
      }

      if (adoptedCount === 0) {
        // Create a single neutral active SearchProfile with zero hardcoded domain terms
        await db.searchProfile.create({
          data: {
            userAccountId: userAccountId || null,
            name: "Primary Search",
            isPrimary: true,
            isActive: true,
            targetOccupations: JSON.stringify([]),
            targetIndustries: JSON.stringify([]),
            workModes: JSON.stringify(["HYBRID", "REMOTE", "ON_SITE"]),
            employmentPreferences: JSON.stringify(["FULL_TIME", "CONTRACT"]),
            minMatchScore: 40,
            mustHave: JSON.stringify([]),
            prefer: JSON.stringify([]),
            niceToHave: JSON.stringify([]),
            exclude: JSON.stringify([]),
            explore: JSON.stringify([]),
            territoryId: territory.id,
          },
        });
      }
    }

    return { careerProfile, territory };
  } catch (error) {
    console.error("Failed to seed V2 profiles:", error);
    return null;
  }
}
