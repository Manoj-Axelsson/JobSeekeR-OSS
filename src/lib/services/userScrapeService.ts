import { db } from "@/lib/db";
import { fetchSwedishJobs, jobTechAdToSourceVacancy } from "@/lib/services/jobtech";
import { fetchLinkedInSwedishJobs, linkedInAdToSourceVacancy } from "@/lib/services/linkedin";
import { fetchWebbjobbVacancies } from "@/lib/services/webbjobb";
import { ensureV2ProfilesExist } from "@/lib/services/pipeline/seedV2";
import { processScrapedVacancy } from "@/lib/services/scraperEvaluator";
import { SourceVacancy } from "@/lib/services/identity";
import { getPublicationCutoff, isFreshPublicationDate } from "@/lib/services/publicationFreshness";
import { selectFeedJobs } from "@/lib/services/feedSelection";

function parseStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
    }
  } catch {}
  return [];
}

export interface UserScrapeSummary {
  success: boolean;
  userAccountId: string;
  scannedAt: Date;
  totalFound: number;
  totalMatched: number;
  newAdded: number;
  expiredCount: number;
  activeProfilesCount: number;
  message?: string;
}

/**
 * Runs a strictly user-scoped job search and evaluation in Sweden (Phase 1)
 * using only that user's configured SearchProfiles, CareerProfile, skills, and qualifications.
 */
export async function runUserScopedScrape(userAccountId: string): Promise<UserScrapeSummary> {
  const startTime = new Date();
  const publicationCutoff = getPublicationCutoff(startTime);

  let totalFound = 0;
  let totalMatched = 0;
  let newAdded = 0;
  let expiredCount = 0;

  await ensureV2ProfilesExist(userAccountId);

  const activeSearchProfiles = await db.searchProfile.findMany({
    where: { userAccountId, isActive: true },
    include: { territory: true },
  });

  const activeCareerProfile = await db.careerProfile.findFirst({
    where: { userAccountId },
  });

  const userProfile = db.userProfile?.findFirst
    ? await db.userProfile.findFirst({ where: { userAccountId } })
    : null;

  const candidateSkills = parseStringArray(activeCareerProfile?.skills);
  const candidateQualifications = parseStringArray(activeCareerProfile?.qualifications);
  const candidateLanguages = (userProfile?.languages || "")
    .split(",")
    .map((l) => l.trim())
    .filter(Boolean);
  const candidateName = userProfile?.name || "Candidate";

  const combinedSearchTerms = new Set<string>();

  activeSearchProfiles.forEach((sp) => {
    const occupations = parseStringArray(sp.targetOccupations);
    const preferences = parseStringArray(sp.prefer);
    const mustHave = parseStringArray(sp.mustHave);

    for (const term of [...occupations, ...preferences, ...mustHave]) {
      if (term) combinedSearchTerms.add(term);
    }
  });

  const searchTermsArray = Array.from(combinedSearchTerms);

  // If the user has not configured any search terms yet, skip external searches without hardcoded fallbacks
  if (searchTermsArray.length === 0) {
    return {
      success: true,
      userAccountId,
      scannedAt: startTime,
      totalFound: 0,
      totalMatched: 0,
      newAdded: 0,
      expiredCount: 0,
      activeProfilesCount: activeSearchProfiles.length,
      message:
        "No search terms configured yet. Add target roles, preferred keywords, or import a configuration file to run a search.",
    };
  }

  const fourteenDaysAgo = new Date();
  fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 14);

  const expireResult = await db.jobAd.updateMany({
    where: {
      userAccountId,
      status: "NEW",
      OR: [{ publishedAt: { lt: fourteenDaysAgo } }, { deadline: { lt: startTime } }],
    },
    data: {
      status: "DISCARDED",
    },
  });

  expiredCount = expireResult.count;

  const [rawJobTechAds, rawLinkedInAds, webbjobbVacancies] = await Promise.all([
    fetchSwedishJobs(searchTermsArray, publicationCutoff),
    fetchLinkedInSwedishJobs(searchTermsArray, publicationCutoff),
    fetchWebbjobbVacancies(undefined, publicationCutoff),
  ]);

  const jobTechVacancies = rawJobTechAds.map(jobTechAdToSourceVacancy);
  const linkedInVacancies = rawLinkedInAds.map(linkedInAdToSourceVacancy);

  // Filter Webbjobb RSS items to those matching at least one configured search term before scoring
  const searchTermsLower = searchTermsArray.map((t) => t.toLowerCase());
  const relevantWebbjobbVacancies = webbjobbVacancies.filter((v) => {
    const text = `${v.title} ${v.description}`.toLowerCase();
    return searchTermsLower.some((term) => text.includes(term));
  });

  const allVacancies: SourceVacancy[] = [
    ...jobTechVacancies,
    ...linkedInVacancies,
    ...relevantWebbjobbVacancies,
  ];

  totalFound = allVacancies.length;

  for (const vacancy of allVacancies) {
    if (!isFreshPublicationDate(vacancy.publishedAt, publicationCutoff, startTime)) {
      continue;
    }

    const res = await processScrapedVacancy({
      db,
      userAccountId,
      candidateName,
      candidateQualifications,
      candidateLanguages,
      sourceVacancy: vacancy,
      activeSearchProfiles,
      activeCareerProfile,
      candidateSkills,
    });

    if (res.isMatched) {
      totalMatched++;
    }

    if (res.isNew && res.isMatched) {
      newAdded++;
    }
  }

  const allNewJobs = await db.jobAd.findMany({
    where: { userAccountId, status: "NEW" },
  });

  const { surplusToDemote } = selectFeedJobs(allNewJobs, 15, 10);

  for (const job of surplusToDemote) {
    await db.jobAd.update({
      where: { id: job.id },
      data: { feedType: "DISCOVERY" },
    });
  }

  return {
    success: true,
    userAccountId,
    scannedAt: startTime,
    totalFound,
    totalMatched,
    newAdded,
    expiredCount,
    activeProfilesCount: activeSearchProfiles.length,
  };
}
