import type { PrismaClient, Prisma, CareerProfile } from "@prisma/client";
import { evaluateOpportunityAssessment, MatchResult } from "@/lib/services/matcher";
import { resolveCanonicalJob, SourceVacancy, createIngestionInput } from "@/lib/services/identity";
import type { PreferencesConfig, TerritoryConfig } from "@/lib/services/pipeline/eligibility";

export type SearchProfileWithTerritory = Prisma.SearchProfileGetPayload<{
  include: { territory: true };
}>;

export interface ProcessVacancyParams {
  db: PrismaClient;
  userAccountId?: string | null;
  candidateName?: string;
  candidateQualifications?: string[];
  candidateLanguages?: string[];
  sourceVacancy?: SourceVacancy;
  externalId?: string;
  title?: string;
  company?: string;
  location?: string;
  description?: string;
  webpageUrl?: string | null;
  source?: string;
  publishedAt?: Date;
  deadline?: Date | null;
  activeSearchProfiles: SearchProfileWithTerritory[];
  activeCareerProfile: CareerProfile | null;
  candidateSkills: string[];
}

export interface ProcessVacancyResult {
  isMatched: boolean;
  isNew: boolean;
}

function parseJsonStringArray(raw: string | null | undefined, fallback: string[] = []): string[] {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
    }
  } catch {}
  return fallback;
}

/**
 * Encapsulates multi-profile, user-scoped vacancy assessment and canonical job persistence.
 * Evaluates BEFORE persisting so unmatched/excluded/ineligible ads never pollute the user's feed.
 */
export async function processScrapedVacancy(
  params: ProcessVacancyParams
): Promise<ProcessVacancyResult> {
  const {
    db,
    userAccountId = null,
    candidateName = "Candidate",
    candidateQualifications = [],
    candidateLanguages = [],
    sourceVacancy,
    activeSearchProfiles,
    activeCareerProfile,
    candidateSkills,
  } = params;

  const vacancy: SourceVacancy = sourceVacancy || {
    externalId: params.externalId!,
    title: params.title!,
    company: params.company!,
    location: params.location!,
    description: params.description!,
    webpageUrl: params.webpageUrl || null,
    source: params.source!,
    publishedAt: params.publishedAt || new Date(),
    deadline: params.deadline || null,
  };

  const { externalId, title, company, location, description } = vacancy;

  let highestOverallMatchScore = -1;
  let primaryFeedType: "PRIMARY" | "DISCOVERY" = "DISCOVERY";
  let bestMatchResult: MatchResult | null = null;
  const matchedProfileEvals: Array<{ searchProfileId: string; match: MatchResult }> = [];

  for (const sp of activeSearchProfiles) {
    if ("isActive" in sp && sp.isActive === false) continue;

    const prefs: PreferencesConfig = {
      mustHave: parseJsonStringArray(sp.mustHave),
      prefer: parseJsonStringArray(sp.prefer),
      niceToHave: parseJsonStringArray(sp.niceToHave),
      exclude: parseJsonStringArray(sp.exclude),
      explore: parseJsonStringArray(sp.explore),
      targetOccupations: parseJsonStringArray(sp.targetOccupations),
    };
    const targetIndustries = parseJsonStringArray(sp.targetIndustries);

    let territory: TerritoryConfig | undefined = undefined;
    if (sp.territory) {
      territory = {
        countries: parseJsonStringArray(sp.territory.countries, ["SE"]),
        regions: parseJsonStringArray(sp.territory.regions),
        municipalities: parseJsonStringArray(sp.territory.municipalities),
        cities: parseJsonStringArray(sp.territory.cities),
        remotePolicy: (sp.territory.remotePolicy as TerritoryConfig["remotePolicy"]) || "ALLOWED",
        discoveryPolicy:
          (sp.territory.discoveryPolicy as TerritoryConfig["discoveryPolicy"]) || "SHOW_SEPARATELY",
      };
    }

    const effectiveLocation = [location, vacancy.municipality, vacancy.region]
      .filter(Boolean)
      .join(", ");

    const match = evaluateOpportunityAssessment(
      {
        id: externalId,
        externalId,
        title,
        company,
        location: effectiveLocation || location,
        description,
        requiredSkills: vacancy.requiredSkills,
        preferredSkills: vacancy.preferredSkills,
        occupationLabel: vacancy.occupationLabel,
      },
      {
        name: candidateName,
        headline: activeCareerProfile?.headline || "",
        languages: candidateLanguages,
        skills: candidateSkills,
        qualifications: candidateQualifications,
        targetRoles: prefs.targetOccupations,
        preferredLocations: territory?.cities || [],
        targetIndustries,
        preferences: prefs,
        territory,
      }
    );

    const minScore = sp.minMatchScore ?? 40;
    const isEligibleForProfile =
      match.eligibilityStatus !== "DISCARDED" &&
      match.eligibilityStatus !== "INELIGIBLE" &&
      match.matchScore >= minScore;

    if (isEligibleForProfile) {
      matchedProfileEvals.push({ searchProfileId: sp.id, match });

      if (match.matchScore > highestOverallMatchScore) {
        highestOverallMatchScore = match.matchScore;
        bestMatchResult = match;
        if (sp.isPrimary) primaryFeedType = match.feedType;
      } else if (!bestMatchResult) {
        bestMatchResult = match;
      }
    }
  }

  if (matchedProfileEvals.length === 0 || !bestMatchResult) {
    return { isMatched: false, isNew: false };
  }

  const ingestionInput = createIngestionInput(vacancy, {
    userAccountId,
    status: "NEW",
  });

  const { job: jobRecord, isNew: isNewJob } = await resolveCanonicalJob(db, ingestionInput);

  for (const { searchProfileId, match } of matchedProfileEvals) {
    await db.jobAdSearchProfile.upsert({
      where: {
        jobId_searchProfileId: {
          jobId: jobRecord.id,
          searchProfileId,
        },
      },
      create: {
        jobId: jobRecord.id,
        searchProfileId,
        feedType: match.feedType,
        eligibilityStatus: match.eligibilityStatus,
        capabilityScore: match.capabilityScore,
        intentScore: match.intentScore,
        totalMatchScore: match.matchScore,
        matchedSkills: JSON.stringify(match.matchedSkills),
        missingSkills: JSON.stringify(match.missingSkills),
        probableOccupations: JSON.stringify(match.probableOccupations),
      },
      update: {
        feedType: match.feedType,
        eligibilityStatus: match.eligibilityStatus,
        capabilityScore: match.capabilityScore,
        intentScore: match.intentScore,
        totalMatchScore: match.matchScore,
        matchedSkills: JSON.stringify(match.matchedSkills),
        missingSkills: JSON.stringify(match.missingSkills),
        probableOccupations: JSON.stringify(match.probableOccupations),
      },
    });
  }

  await db.jobAd.update({
    where: { id: jobRecord.id },
    data: {
      matchScore: Math.max(0, highestOverallMatchScore),
      feedType: primaryFeedType,
      eligibilityStatus: bestMatchResult.eligibilityStatus || "ELIGIBLE",
      capabilityScore: bestMatchResult.capabilityScore || 0,
      intentScore: bestMatchResult.intentScore || 0,
      matchedSkills: JSON.stringify(bestMatchResult.matchedSkills || []),
      missingSkills: JSON.stringify(bestMatchResult.missingSkills || []),
      assessmentVersion: "3.0.0",
      matchGrade: bestMatchResult.newAssessment?.match.grade || null,
      assessmentConfidence:
        bestMatchResult.newAssessment?.confidence.assessmentConfidence || null,
      canonicalLocation: location,
      hardRequirements: bestMatchResult.newAssessment?.eligibility.hardRequirements
        ? JSON.stringify(bestMatchResult.newAssessment.eligibility.hardRequirements)
        : null,
      matchedRequirements: JSON.stringify(bestMatchResult.matchedSkills || []),
      missingRequirements: JSON.stringify(bestMatchResult.missingSkills || []),
      enrichmentData: bestMatchResult.enrichment
        ? JSON.stringify(bestMatchResult.enrichment)
        : null,
      positioningData: bestMatchResult.positioning
        ? JSON.stringify(bestMatchResult.positioning)
        : null,
      legacyMatchScore: bestMatchResult.legacyMatchScore ?? null,
    },
  });

  return { isMatched: true, isNew: isNewJob };
}
