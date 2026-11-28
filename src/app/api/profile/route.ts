import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ensureV2ProfilesExist } from "@/lib/services/pipeline/seedV2";
import { getAuthenticatedUser } from "@/lib/authHelper";
import { runUserScopedScrape } from "@/lib/services/userScrapeService";

export const dynamic = "force-dynamic";

function safeParseArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
    }
  } catch {}
  return [];
}

function safeParseObject(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {}
  return {};
}

function normalizeStringArray(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const map = new Map<string, string>();
  for (const val of input) {
    if (typeof val !== "string") continue;
    const trimmed = val.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!map.has(key)) map.set(key, trimmed);
  }
  return Array.from(map.values());
}

function flattenSkillsInput(skills: unknown): {
  flatList: string[];
  structuredObj: Record<string, string[]>;
} {
  if (Array.isArray(skills)) {
    const list = normalizeStringArray(skills);
    return { flatList: list, structuredObj: { custom: list } };
  }
  if (skills && typeof skills === "object") {
    const obj = skills as Record<string, unknown>;
    const flat = normalizeStringArray(Object.values(obj).flat());
    const cleanObj: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(obj)) {
      cleanObj[k] = normalizeStringArray(v);
    }
    return { flatList: flat, structuredObj: cleanObj };
  }
  return { flatList: [], structuredObj: { custom: [] } };
}

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureV2ProfilesExist(user.id);

    let profile = await db.userProfile.findFirst({
      where: { userAccountId: user.id },
    });

    const careerProfile = await db.careerProfile.findFirst({
      where: { userAccountId: user.id },
    });
    const searchProfiles = await db.searchProfile.findMany({
      where: { userAccountId: user.id },
      include: { territory: true },
    });
    const userTerritory = db.searchTerritory?.findFirst
      ? await db.searchTerritory.findFirst({ where: { userAccountId: user.id } })
      : null;

    if (!profile) {
      profile = await db.userProfile.create({
        data: {
          userAccountId: user.id,
          name: user.name || "Candidate",
          headline: "",
          location: "Sweden",
          languages: "",
          targetRoles: JSON.stringify([]),
          skills: JSON.stringify({ custom: [] }),
          minMatchScore: 40,
        },
      });
    }

    const formattedSearchProfiles = searchProfiles
      .filter((sp) => !("isActive" in sp) || sp.isActive !== false)
      .map((sp) => ({
        ...sp,
        targetOccupations: safeParseArray(sp.targetOccupations),
        targetIndustries: safeParseArray(sp.targetIndustries),
        workModes: safeParseArray(sp.workModes),
        employmentPreferences: safeParseArray(sp.employmentPreferences),
        mustHave: safeParseArray(sp.mustHave),
        prefer: safeParseArray(sp.prefer),
        niceToHave: safeParseArray(sp.niceToHave),
        exclude: safeParseArray(sp.exclude),
        explore: safeParseArray(sp.explore),
        territory: sp.territory
          ? {
              ...sp.territory,
              countries: safeParseArray(sp.territory.countries),
              regions: safeParseArray(sp.territory.regions),
              municipalities: safeParseArray(sp.territory.municipalities),
              cities: safeParseArray(sp.territory.cities),
            }
          : null,
      }));

    const resolvedTerritory =
      formattedSearchProfiles.find((sp) => sp.territory)?.territory ||
      (userTerritory
        ? {
            ...userTerritory,
            countries: safeParseArray(userTerritory.countries),
            regions: safeParseArray(userTerritory.regions),
            municipalities: safeParseArray(userTerritory.municipalities),
            cities: safeParseArray(userTerritory.cities),
          }
        : null);

    const parsedQualifications = safeParseArray(careerProfile?.qualifications);
    const parsedCareerSkills = safeParseArray(careerProfile?.skills);

    return NextResponse.json({
      ...profile,
      name: user.name || profile.name,
      targetRoles: safeParseArray(profile.targetRoles),
      skills: safeParseObject(profile.skills),
      qualifications: parsedQualifications,
      excludedCompanies: safeParseArray(profile.excludedCompanies),
      searchProfiles: formattedSearchProfiles,
      territory: resolvedTerritory,
      v2: {
        careerProfile: careerProfile
          ? {
              ...careerProfile,
              skills: parsedCareerSkills,
              experience: safeParseArray(careerProfile.experience),
              qualifications: parsedQualifications,
              currentRoles: safeParseArray(careerProfile.currentRoles),
            }
          : null,
        searchProfiles: formattedSearchProfiles,
        territory: resolvedTerritory,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "";
    return NextResponse.json({ error: message || "Failed to fetch profile" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const {
      name,
      headline,
      summary,
      location,
      languages,
      targetRoles,
      skills,
      qualifications,
      prefer,
      mustHave,
      niceToHave,
      exclude,
      explore,
      targetIndustries,
      territory,
      minMatchScore,
      excludedCompanies,
      replaceProfile,
      resetFeed,
      triggerScan,
    } = body;

    let profile = await db.userProfile.findFirst({
      where: { userAccountId: user.id },
    });

    const existingTargetRoles = safeParseArray(profile?.targetRoles);
    const existingSkillsObj = safeParseObject(profile?.skills);
    const existingExcluded = safeParseArray(profile?.excludedCompanies);

    const normalizedTargetRoles =
      targetRoles !== undefined ? normalizeStringArray(targetRoles) : existingTargetRoles;

    const skillsProvided = skills !== undefined;
    const flattenedSkills = skillsProvided
      ? flattenSkillsInput(skills)
      : {
          flatList: normalizeStringArray(Object.values(existingSkillsObj).flat()),
          structuredObj: existingSkillsObj,
        };

    const dataToSave = {
      userAccountId: user.id,
      name: typeof name === "string" && name.trim() ? name.trim() : user.name || profile?.name || "Candidate",
      headline: headline !== undefined ? String(headline).trim() : profile?.headline || "",
      location: location !== undefined ? String(location).trim() || "Sweden" : profile?.location || "Sweden",
      languages: languages !== undefined ? String(languages).trim() : profile?.languages || "",
      targetRoles: JSON.stringify(normalizedTargetRoles),
      skills: JSON.stringify(flattenedSkills.structuredObj),
      minMatchScore: minMatchScore ?? profile?.minMatchScore ?? 40,
      excludedCompanies: JSON.stringify(
        excludedCompanies !== undefined ? normalizeStringArray(excludedCompanies) : existingExcluded
      ),
    };

    if (profile) {
      profile = await db.userProfile.update({
        where: { id: profile.id },
        data: dataToSave,
      });
    } else {
      profile = await db.userProfile.create({
        data: dataToSave,
      });
    }

    // Keep CareerProfile synchronized for authenticated user
    let career = await db.careerProfile.findFirst({
      where: { userAccountId: user.id },
    });

    const careerUpdates: Record<string, string> = {};
    if (headline !== undefined) careerUpdates.headline = dataToSave.headline;
    if (summary !== undefined) careerUpdates.summary = String(summary).trim();
    if (skillsProvided) careerUpdates.skills = JSON.stringify(flattenedSkills.flatList);
    if (qualifications !== undefined) {
      careerUpdates.qualifications = JSON.stringify(normalizeStringArray(qualifications));
    }
    if (targetRoles !== undefined) {
      careerUpdates.currentRoles = JSON.stringify(normalizedTargetRoles);
    }

    if (career && Object.keys(careerUpdates).length > 0) {
      career = await db.careerProfile.update({
        where: { id: career.id },
        data: careerUpdates,
      });
    } else if (!career && Object.keys(careerUpdates).length > 0) {
      career = await db.careerProfile.create({
        data: {
          userAccountId: user.id,
          headline: careerUpdates.headline || dataToSave.headline,
          summary: careerUpdates.summary || "",
          skills: careerUpdates.skills || JSON.stringify(flattenedSkills.flatList),
          qualifications: careerUpdates.qualifications || JSON.stringify([]),
          currentRoles: careerUpdates.currentRoles || JSON.stringify(normalizedTargetRoles),
          experience: JSON.stringify([]),
        },
      });
    }

    // Sync user-owned SearchTerritory (Phase 1 strictly SE) & active primary SearchProfile
    const hasSearchUpdates =
      targetRoles !== undefined ||
      prefer !== undefined ||
      mustHave !== undefined ||
      niceToHave !== undefined ||
      exclude !== undefined ||
      explore !== undefined ||
      targetIndustries !== undefined ||
      territory !== undefined ||
      minMatchScore !== undefined ||
      replaceProfile === true;

    if (hasSearchUpdates && db.searchProfile?.findMany) {
      let userTerritory = db.searchTerritory?.findFirst
        ? await db.searchTerritory.findFirst({ where: { userAccountId: user.id } })
        : null;

      if (territory && typeof territory === "object" && db.searchTerritory?.create) {
        const terrInput = territory as Record<string, unknown>;
        const territoryData = {
          userAccountId: user.id,
          name:
            typeof terrInput.name === "string" && terrInput.name.trim()
              ? terrInput.name.trim()
              : "Sweden Territory",
          countries: JSON.stringify(["SE"]),
          regions: JSON.stringify(normalizeStringArray(terrInput.regions)),
          municipalities: JSON.stringify(normalizeStringArray(terrInput.municipalities)),
          cities: JSON.stringify(normalizeStringArray(terrInput.cities)),
          remotePolicy:
            terrInput.remotePolicy === "REQUIRED" ||
            terrInput.remotePolicy === "ALLOWED" ||
            terrInput.remotePolicy === "NO_REMOTE"
              ? terrInput.remotePolicy
              : userTerritory?.remotePolicy || "ALLOWED",
          discoveryPolicy:
            terrInput.discoveryPolicy === "SHOW_SEPARATELY" ||
            terrInput.discoveryPolicy === "STRICT_LOCAL_ONLY"
              ? terrInput.discoveryPolicy
              : userTerritory?.discoveryPolicy || "SHOW_SEPARATELY",
        };
        if (userTerritory && db.searchTerritory.update) {
          userTerritory = await db.searchTerritory.update({
            where: { id: userTerritory.id },
            data: territoryData,
          });
        } else {
          userTerritory = await db.searchTerritory.create({ data: territoryData });
        }
      } else if (!userTerritory && db.searchTerritory?.create) {
        userTerritory = await db.searchTerritory.create({
          data: {
            userAccountId: user.id,
            name: "Sweden Territory",
            countries: JSON.stringify(["SE"]),
            regions: JSON.stringify([]),
            municipalities: JSON.stringify([]),
            cities: JSON.stringify(
              dataToSave.location && dataToSave.location.toLowerCase() !== "sweden"
                ? dataToSave.location
                    .split(",")
                    .map((s: string) => s.trim())
                    .filter(Boolean)
                : []
            ),
          },
        });
      }

      const existingSearchProfiles = await db.searchProfile.findMany({
        where: { userAccountId: user.id },
      });

      if (replaceProfile === true && db.searchProfile.deleteMany) {
        await db.searchProfile.deleteMany({ where: { userAccountId: user.id } });
        await db.searchProfile.create({
          data: {
            userAccountId: user.id,
            name: dataToSave.headline || "Primary Search",
            isPrimary: true,
            isActive: true,
            targetOccupations: JSON.stringify(normalizedTargetRoles),
            targetIndustries: JSON.stringify(normalizeStringArray(targetIndustries)),
            mustHave: JSON.stringify(normalizeStringArray(mustHave)),
            prefer: JSON.stringify(
              prefer !== undefined ? normalizeStringArray(prefer) : flattenedSkills.flatList
            ),
            niceToHave: JSON.stringify(normalizeStringArray(niceToHave)),
            exclude: JSON.stringify(normalizeStringArray(exclude)),
            explore: JSON.stringify(normalizeStringArray(explore)),
            minMatchScore: dataToSave.minMatchScore,
            territoryId: userTerritory?.id || null,
          },
        });
      } else if (existingSearchProfiles.length > 0 && db.searchProfile.update) {
        const primarySp =
          existingSearchProfiles.find((sp) => sp.isPrimary) || existingSearchProfiles[0];
        const spUpdate: Record<string, unknown> = {
          isActive: true,
        };
        if (targetRoles !== undefined) {
          spUpdate.targetOccupations = JSON.stringify(normalizedTargetRoles);
        }
        if (prefer !== undefined) {
          spUpdate.prefer = JSON.stringify(normalizeStringArray(prefer));
        }
        if (mustHave !== undefined) {
          spUpdate.mustHave = JSON.stringify(normalizeStringArray(mustHave));
        }
        if (niceToHave !== undefined) {
          spUpdate.niceToHave = JSON.stringify(normalizeStringArray(niceToHave));
        }
        if (exclude !== undefined) {
          spUpdate.exclude = JSON.stringify(normalizeStringArray(exclude));
        }
        if (explore !== undefined) {
          spUpdate.explore = JSON.stringify(normalizeStringArray(explore));
        }
        if (targetIndustries !== undefined) {
          spUpdate.targetIndustries = JSON.stringify(normalizeStringArray(targetIndustries));
        }
        if (minMatchScore !== undefined) {
          spUpdate.minMatchScore = dataToSave.minMatchScore;
        }
        if (userTerritory?.id) {
          spUpdate.territoryId = userTerritory.id;
        }
        await db.searchProfile.update({
          where: { id: primarySp.id },
          data: spUpdate,
        });
      } else if (db.searchProfile.create) {
        await db.searchProfile.create({
          data: {
            userAccountId: user.id,
            name: dataToSave.headline || "Primary Search",
            isPrimary: true,
            isActive: true,
            targetOccupations: JSON.stringify(normalizedTargetRoles),
            targetIndustries: JSON.stringify(normalizeStringArray(targetIndustries)),
            mustHave: JSON.stringify(normalizeStringArray(mustHave)),
            prefer: JSON.stringify(
              prefer !== undefined ? normalizeStringArray(prefer) : flattenedSkills.flatList
            ),
            niceToHave: JSON.stringify(normalizeStringArray(niceToHave)),
            exclude: JSON.stringify(normalizeStringArray(exclude)),
            explore: JSON.stringify(normalizeStringArray(explore)),
            minMatchScore: dataToSave.minMatchScore,
            territoryId: userTerritory?.id || null,
          },
        });
      }
    }

    let clearedNewJobsCount = 0;
    if (resetFeed === true && db.jobAd?.deleteMany) {
      const clearRes = await db.jobAd.deleteMany({
        where: {
          userAccountId: user.id,
          status: "NEW",
          applications: { none: {} },
        },
      });
      clearedNewJobsCount = clearRes.count ?? 0;
    }

    let scanResult = null;
    if (triggerScan === true) {
      scanResult = await runUserScopedScrape(user.id);
    }

    return NextResponse.json({
      ...profile,
      targetRoles: safeParseArray(profile.targetRoles),
      skills: safeParseObject(profile.skills),
      qualifications: safeParseArray(career?.qualifications),
      excludedCompanies: safeParseArray(profile.excludedCompanies),
      clearedNewJobsCount,
      scanResult,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "";
    return NextResponse.json({ error: message || "Failed to update profile" }, { status: 500 });
  }
}
