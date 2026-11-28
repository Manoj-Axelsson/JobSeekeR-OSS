import { decisionSupportEngine, DecisionSupportContext } from "../../intelligence";
import { classifyOccupation, OccupationCandidate } from "./pipeline/classifier";
import {
  evaluateEligibility,
  EligibilityResult,
  PreferencesConfig,
  TerritoryConfig,
} from "./pipeline/eligibility";
import { evaluateCapabilityAndIntent } from "./pipeline/scoring";
import { assessOpportunity } from "../../intelligence/assessment/evaluator";
import {
  evaluateHistoryIntelligence,
  ApplicationRecord,
} from "../../intelligence/assessment/historyIntelligence";
import { enrichOpportunity, JobEnrichment } from "../../intelligence/assessment/enrichmentEngine";
import {
  generateCandidatePositioning,
  CandidatePositioning,
} from "../../intelligence/assessment/candidatePositioning";
import { resolveCanonicalLocation } from "../../intelligence/assessment/locationResolver";
import { OpportunityAssessment } from "../../intelligence/assessment/contract";
import { createCandidateEvidenceModel } from "../../intelligence/assessment/evidence";
import { NonNumericalOpportunityAssessment } from "../../intelligence/assessment/NonNumericalContract";
import { evaluateMandatoryGates } from "../../intelligence/assessment/MandatoryGateEvaluator";
import { computeMatchDiagnostics } from "../../intelligence/assessment/NonNumericalMatchEngine";
import { evaluateNonNumericalAssessmentPayload } from "../../intelligence/assessment/QualitativeRecommendationEngine";

export interface MatchResult {
  matchScore: number;
  capabilityScore: number;
  intentScore: number;
  feedType: "PRIMARY" | "DISCOVERY";
  eligibilityStatus: "ELIGIBLE" | "INELIGIBLE" | "DISCARDED";
  probableOccupations: OccupationCandidate[];
  matchedSkills: string[];
  missingSkills: string[];
  matchedNiceToHave: string[];
  domainScores: {
    software: number;
    systems: number;
    quality: number;
    industrial: number;
  };
  analysis: {
    whyMatched: string[];
    whatLacking: string[];
    coverLetterPitch: {
      openingHook: string;
      keyStrengthsToLeadWith: string[];
      gapMitigationStrategy: string;
      suggestedBulletPoints: string[];
    };
  };
  decisionSupport?: DecisionSupportContext;
  eligibilityDetails: EligibilityResult;

  // Phase 12 Additive Structurally Versioned Assessment Extensions
  newAssessment?: OpportunityAssessment;
  nonNumericalAssessment?: NonNumericalOpportunityAssessment;
  enrichment?: JobEnrichment | null;
  positioning?: CandidatePositioning | null;
  legacyMatchScore?: number;
}

const TAXONOMY = {
  software: [
    "react",
    "typescript",
    "next.js",
    "nextjs",
    "node.js",
    "nodejs",
    "express",
    "postgresql",
    "postgres",
    "sql",
    "rest",
    "api",
    "git",
    "github",
    "frontend",
    "fullstack",
    "web",
    "tailwind",
    "vercel",
    "render",
    "javascript",
    "developer",
    "software engineer",
    "frontend developer",
    "backend",
    "cloud",
    "aws",
    "azure",
    "gcp",
    "kubernetes",
    "docker",
    "python",
    "terraform",
    "devops",
    "infrastructure",
  ],
  systems: [
    "systems engineering",
    "systems engineer",
    "systems thinking",
    "software architecture",
    "system architecture",
    "requirements engineering",
    "requirement engineer",
    "requirements management",
    "validation",
    "verification",
    "technical documentation",
    "plm",
    "business analyst",
    "system analyst",
    "lifecycle",
    "specification",
    "solutions engineer",
  ],
  quality: [
    "six sigma",
    "lean",
    "dmaic",
    "fmea",
    "poka-yoke",
    "root cause",
    "quality assurance",
    "qa",
    "process optimization",
    "standard work",
    "continuous improvement",
    "validation",
    "quality engineer",
    "test engineer",
    "verification engineer",
    "iso 9001",
    "audit",
  ],
  industrial: [
    "manufacturing",
    "manufacturing engineer",
    "production developer",
    "production engineer",
    "industrial digitalization",
    "industry 4.0",
    "automation",
    "automation engineer",
    "cnc",
    "cad",
    "cam",
    "cad/cam",
    "preventive maintenance",
    "uptime",
    "plant",
    "factory",
    "assembly",
  ],
};

export function evaluateJobMatch(
  title: string,
  description: string,
  customProfileSkills: string[] = [],
  userName: string = "Candidate",
  userHeadline: string = "",
  companyName: string = "Employer Posting",
  jobLocation: string = "Sweden",
  searchProfilePreferences?: PreferencesConfig,
  searchTerritoryConfig?: TerritoryConfig
): MatchResult {
  const text = `${title} ${description}`.toLowerCase();

  // 1. Probabilistic Occupation Classification (SSYK/ISCO metadata)
  const probableOccupations = classifyOccupation(title, description);

  // Neutral Preferences & Sweden Territory if omitted (zero hardcoded profession or city assumptions)
  const prefs: PreferencesConfig = searchProfilePreferences || {
    mustHave: [],
    prefer: [],
    niceToHave: [],
    exclude: [],
    explore: [],
    targetOccupations: [],
  };

  const territory: TerritoryConfig = searchTerritoryConfig || {
    countries: ["SE"],
    regions: [],
    municipalities: [],
    cities: [],
    remotePolicy: "ALLOWED",
    discoveryPolicy: "SHOW_SEPARATELY",
  };

  // 2. Evaluate Eligibility & Feed Routing (Must Have, Exclude, Territory, Primary vs Discovery)
  const eligibility = evaluateEligibility(
    title,
    jobLocation,
    description,
    companyName,
    prefs,
    territory
  );

  // 3. Separate Capability Fit Score from Intent Fit Score
  const dualScores = evaluateCapabilityAndIntent(
    title,
    description,
    customProfileSkills,
    userHeadline,
    prefs.prefer,
    prefs.niceToHave,
    prefs.targetOccupations
  );

  // 4. Calculate observational domain scores strictly for legacy telemetry compatibility
  const obsMatchedSet = new Set<string>(dualScores.matchedSkills);

  const domainScores = {
    software: calculateDomainScore(text, TAXONOMY.software, obsMatchedSet),
    systems: calculateDomainScore(text, TAXONOMY.systems, obsMatchedSet),
    quality: calculateDomainScore(text, TAXONOMY.quality, obsMatchedSet),
    industrial: calculateDomainScore(text, TAXONOMY.industrial, obsMatchedSet),
  };

  // 5. Synthesize 5-Stage Decision Support Engine
  const oppEntity = {
    id: "opp-live",
    title,
    company: companyName,
    location: jobLocation,
    description,
    workingModel: (text.includes("remote")
      ? "REMOTE"
      : text.includes("hybrid")
        ? "HYBRID"
        : "ON_SITE") as "REMOTE" | "HYBRID" | "ON_SITE",
  };

  const candidateProfile = {
    name: userName || "Candidate",
    targetRoleTitle: userHeadline || prefs.targetOccupations[0] || "Candidate",
    superpowers: dualScores.transferableStrengths.slice(0, 3),
    verifiedEvidence: dualScores.matchedSkills.map((s, idx) => ({
      id: `ev-${idx}`,
      achievementText: `Demonstrated capability in ${s}`,
      associatedCompetency: s,
    })),
  };

  const decisionPreferences = {
    targetRoles: prefs.targetOccupations.length > 0 ? prefs.targetOccupations : [title],
    preferredLocations: [jobLocation],
    skills: dualScores.matchedSkills,
    workingModelPreference: oppEntity.workingModel,
  };

  const decisionSupport = decisionSupportEngine.evaluateDecisionSupport(
    oppEntity,
    candidateProfile,
    decisionPreferences
  );

  // 6. Generate Narrative Analysis for Cover Letter & Pitch Strategy
  const whyMatched: string[] = [
    `[${eligibility.feedType} FEED] ${decisionSupport.stage1Opportunity.pursuitRecommendation}`,
    ...eligibility.reasons,
  ];

  const whatLacking: string[] =
    decisionSupport.stage3Positioning.missingEvidenceWarnings.length > 0
      ? decisionSupport.stage3Positioning.missingEvidenceWarnings
      : ["No critical skill gaps identified. Profile covers the core requirements."];

  return {
    matchScore: dualScores.totalMatchScore,
    capabilityScore: dualScores.capabilityScore,
    intentScore: dualScores.intentScore,
    feedType: eligibility.feedType,
    eligibilityStatus: eligibility.status,
    probableOccupations,
    matchedSkills: dualScores.matchedSkills,
    missingSkills: dualScores.missingSkills,
    matchedNiceToHave: dualScores.matchedNiceToHave,
    domainScores,
    analysis: {
      whyMatched,
      whatLacking,
      coverLetterPitch: {
        openingHook: decisionSupport.stage4Coaching.coverLetterHook,
        keyStrengthsToLeadWith: decisionSupport.stage3Positioning.strongestCompetencies.slice(0, 3),
        gapMitigationStrategy:
          decisionSupport.stage3Positioning.transferableHighlight ||
          "Highlight your verified capabilities and transferable strengths.",
        suggestedBulletPoints: decisionSupport.stage4Coaching.keyInterviewTalkingPoints.slice(0, 3),
      },
    },
    decisionSupport,
    eligibilityDetails: eligibility,
  };
}

/**
 * Phase 12 Unified Assessment Entrypoint
 * Checks USE_NEW_ASSESSMENT_ENGINE feature flag.
 * If true: Opportunity Assessment Framework is authoritative. Legacy runs in strictly observational shadow mode.
 * If false: Rapid rollback to legacy engine.
 */
export function evaluateOpportunityAssessment(
  jobAd: {
    id: string;
    externalId?: string;
    title: string;
    company: string;
    location: string;
    description: string;
    requiredSkills?: string[];
    preferredSkills?: string[];
    occupationLabel?: string;
  },
  candidateProfile?: {
    name?: string;
    headline?: string;
    citizenship?: string;
    citizenships?: string[];
    languages?: string[];
    skills?: string[];
    qualifications?: string[];
    targetRoles?: string[];
    preferredLocations?: string[];
    targetIndustries?: string[];
    workingModelPreference?: "REMOTE" | "HYBRID" | "ON_SITE";
    preferences?: PreferencesConfig;
    territory?: TerritoryConfig;
  },
  history: ApplicationRecord[] = []
): MatchResult {
  const useNewEngine = process.env.USE_NEW_ASSESSMENT_ENGINE === "true";
  const profileInput = candidateProfile || {};

  const combinedSkills = Array.from(
    new Set([
      ...(profileInput.skills || []),
      ...(profileInput.qualifications || []),
    ])
  );

  // Observational Legacy Shadow Mode Execution
  const legacyResult = evaluateJobMatch(
    jobAd.title,
    jobAd.description,
    combinedSkills,
    profileInput.name || "Candidate",
    profileInput.headline || "",
    jobAd.company,
    jobAd.location,
    profileInput.preferences,
    profileInput.territory
  );

  // Incorporate JobTech structured skill labels dynamically into legacy matched/missing skills when present
  if (
    !useNewEngine &&
    ((jobAd.requiredSkills && jobAd.requiredSkills.length > 0) ||
      (jobAd.preferredSkills && jobAd.preferredSkills.length > 0))
  ) {
    const candidateLower = new Set(combinedSkills.map((s) => s.toLowerCase()));
    const adSkills = Array.from(
      new Set([...(jobAd.requiredSkills || []), ...(jobAd.preferredSkills || [])])
    );
    const structuredMatches: string[] = [];
    const structuredMissing: string[] = [];
    for (const s of adSkills) {
      const sLower = s.toLowerCase();
      if (
        candidateLower.has(sLower) ||
        Array.from(candidateLower).some((c) => c.includes(sLower) || sLower.includes(c))
      ) {
        structuredMatches.push(s);
      } else {
        structuredMissing.push(s);
      }
    }
    if (structuredMatches.length > 0) {
      legacyResult.matchedSkills = Array.from(
        new Set([...legacyResult.matchedSkills, ...structuredMatches])
      );
      const boost = Math.min(20, structuredMatches.length * 8);
      legacyResult.capabilityScore = Math.min(100, legacyResult.capabilityScore + boost);
      legacyResult.matchScore = Math.min(
        100,
        Math.round(legacyResult.capabilityScore * 0.55 + legacyResult.intentScore * 0.45)
      );
    }
    if (structuredMissing.length > 0) {
      legacyResult.missingSkills = Array.from(
        new Set([...legacyResult.missingSkills, ...structuredMissing])
      ).slice(0, 8);
    }
  }

  const useNonNumerical =
    process.env.USE_NON_NUMERICAL_ASSESSMENT_ENGINE === "true" ||
    process.env.SHADOW_MODE_NON_NUMERICAL === "true";

  if (!useNewEngine && !useNonNumerical) {
    // Kill Switch Active -> Fall back 100% to configured matcher result
    return legacyResult;
  }

  if (!useNewEngine && useNonNumerical) {
    const locationResolution = resolveCanonicalLocation(
      jobAd.title,
      jobAd.description,
      jobAd.location
    );
    const mandatoryGates = evaluateMandatoryGates(
      { location: jobAd.location, targetCitizenship: "SE" },
      {
        preferredLocations: profileInput.preferredLocations,
        workingModelPreference: profileInput.workingModelPreference,
        languages: profileInput.languages,
        citizenship: profileInput.citizenship,
        citizenships: profileInput.citizenships,
      }
    );
    const matchDiagnostics = computeMatchDiagnostics(
      {
        title: jobAd.title,
        company: jobAd.company,
        location: jobAd.location,
        description: jobAd.description,
        requirements: combinedSkills,
      },
      { skills: combinedSkills }
    );

    return {
      ...legacyResult,
      nonNumericalAssessment: evaluateNonNumericalAssessmentPayload({
        jobTitle: jobAd.title,
        company: jobAd.company,
        canonicalLocation: locationResolution.canonicalLocation,
        mandatoryGates,
        matchDiagnostics,
      }),
    };
  }

  // Feature Flag Active -> Opportunity Assessment Engine is Authoritative
  const locationResolution = resolveCanonicalLocation(
    jobAd.title,
    jobAd.description,
    jobAd.location
  );

  const resolvedTerritoryLocations = Array.from(
    new Set([
      ...(profileInput.preferredLocations || []),
      ...(profileInput.territory?.cities || []),
      ...(profileInput.territory?.municipalities || []),
      ...(profileInput.territory?.regions || []),
    ])
  );

  const assessmentProfile = {
    name: profileInput.name,
    headline: profileInput.headline,
    citizenship: profileInput.citizenship,
    citizenships: profileInput.citizenships,
    languages: profileInput.languages,
    skills: profileInput.skills,
    qualifications: profileInput.qualifications,
    targetRoles:
      profileInput.targetRoles && profileInput.targetRoles.length > 0
        ? profileInput.targetRoles
        : profileInput.preferences?.targetOccupations,
    preferredLocations:
      resolvedTerritoryLocations.length > 0 ? resolvedTerritoryLocations : ["Sweden"],
    preferredKeywords: profileInput.preferences?.prefer,
    mustHaveKeywords: profileInput.preferences?.mustHave,
    niceToHaveKeywords: profileInput.preferences?.niceToHave,
    excludedKeywords: profileInput.preferences?.exclude,
    targetIndustries: profileInput.targetIndustries,
    workingModelPreference: profileInput.workingModelPreference,
  };

  const assessment = assessOpportunity(
    {
      title: jobAd.title,
      description: jobAd.description,
      location: jobAd.location,
      company: jobAd.company,
      requiredSkills: jobAd.requiredSkills,
      preferredSkills: jobAd.preferredSkills,
    },
    assessmentProfile
  );

  const historyResult = evaluateHistoryIntelligence(jobAd, history);

  let effectiveRecommendation = assessment.recommendation.type;
  if (historyResult.hasHistoryConflict) {
    effectiveRecommendation = "SUPPRESS";
  }

  const reqs = assessment.eligibility.hardRequirements;

  const enrichment = enrichOpportunity(
    jobAd,
    {
      title: jobAd.title,
      company: jobAd.company,
      location: locationResolution.canonicalLocation,
      locationResolution,
      seniority: "Mid",
      coreWorkDescription: jobAd.title,
      requirements: reqs,
      technologies: {
        required: jobAd.requiredSkills || assessment.match.matchedRequirements,
        preferred: jobAd.preferredSkills || [],
        desired: [],
      },
      languages: { required: [], preferred: [] },
      citizenshipRequirements: { required: [], preferred: [] },
      experience: { level: "Mid" },
      education: { priority: "ACCEPTED" },
      securityClearanceRequired: false,
      workingModel: "HYBRID",
    },
    {
      ...assessment,
      recommendation: { ...assessment.recommendation, type: effectiveRecommendation },
    },
    {
      targetIndustries: profileInput.targetIndustries,
      occupationLabel: jobAd.occupationLabel,
    }
  );

  const positioning =
    effectiveRecommendation === "PRIMARY"
      ? generateCandidatePositioning(
          jobAd,
          createCandidateEvidenceModel(assessmentProfile),
          assessment,
          enrichment
        )
      : null;

  const whyMatched: string[] = [
    `[${effectiveRecommendation} FEED - Grade ${assessment.match.grade}] Match Score: ${assessment.match.score}%, Intent: ${assessment.intent.score}%`,
    ...assessment.recommendation.reasons,
  ];

  // Check Non-Numerical Evidence Assessment Feature Flag (v3.1.1)
  let nonNumericalAssessment: NonNumericalOpportunityAssessment | undefined;
  if (
    process.env.USE_NON_NUMERICAL_ASSESSMENT_ENGINE === "true" ||
    process.env.SHADOW_MODE_NON_NUMERICAL === "true"
  ) {
    const mandatoryGates = evaluateMandatoryGates(
      {
        location: jobAd.location,
        targetCitizenship: "SE",
      },
      {
        preferredLocations: assessmentProfile.preferredLocations,
        workingModelPreference: profileInput.workingModelPreference,
        languages: profileInput.languages,
        citizenship: profileInput.citizenship,
        citizenships: profileInput.citizenships,
      }
    );

    const matchDiagnostics = computeMatchDiagnostics(
      {
        title: jobAd.title,
        company: jobAd.company,
        location: jobAd.location,
        description: jobAd.description,
        requirements: combinedSkills,
      },
      {
        skills: combinedSkills,
      }
    );

    nonNumericalAssessment = evaluateNonNumericalAssessmentPayload({
      jobTitle: jobAd.title,
      company: jobAd.company,
      canonicalLocation: locationResolution.canonicalLocation,
      mandatoryGates,
      matchDiagnostics,
    });
  }

  return {
    matchScore: assessment.match.score,
    capabilityScore: assessment.match.score,
    intentScore: assessment.intent.score,
    feedType: effectiveRecommendation === "PRIMARY" ? "PRIMARY" : "DISCOVERY",
    eligibilityStatus:
      assessment.eligibility.status === "ELIGIBLE"
        ? "ELIGIBLE"
        : assessment.eligibility.status === "DISCARDED"
          ? "DISCARDED"
          : "INELIGIBLE",
    probableOccupations: legacyResult.probableOccupations,
    matchedSkills: assessment.match.matchedRequirements,
    missingSkills: assessment.match.missingRequirements,
    matchedNiceToHave: [],
    domainScores: legacyResult.domainScores,
    analysis: {
      whyMatched,
      whatLacking:
        assessment.match.missingRequirements.length > 0
          ? assessment.match.missingRequirements
          : ["No critical capability gaps identified."],
      coverLetterPitch: {
        openingHook:
          positioning?.coverLetterHook.theme ||
          `Aligning verified capabilities with ${jobAd.title}.`,
        keyStrengthsToLeadWith: positioning?.strongestEvidence.map((e) => e.competency) || [],
        gapMitigationStrategy:
          positioning?.howToAddressConcern || "Highlight relevant skills and adaptability.",
        suggestedBulletPoints: positioning?.cvPointsToEmphasize || [],
      },
    },
    eligibilityDetails: legacyResult.eligibilityDetails,

    // Additive Structurally Versioned Extensions
    newAssessment: assessment,
    nonNumericalAssessment,
    enrichment,
    positioning,
    legacyMatchScore: legacyResult.matchScore,
  };
}

function calculateDomainScore(
  text: string,
  keywords: string[],
  matchedSet: Set<string>
): number {
  let count = 0;
  for (const kw of keywords) {
    if (text.includes(kw)) {
      count++;
      matchedSet.add(capitalize(kw));
    }
  }

  const ratio = count / Math.min(keywords.length, 8);
  return Math.min(100, Math.round(ratio * 100));
}

function capitalize(str: string): string {
  return str
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}
