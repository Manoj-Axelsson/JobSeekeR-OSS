/**
 * Unified Independent Opportunity Assessment Engine
 * JobSeekR Intelligence Framework v3.0
 *
 * Evaluates raw job ads independently using the new assessment architecture:
 * Eligibility Gate -> Match Engine -> Intent Engine -> Confidence Evaluator -> Recommendation Engine.
 */

import { OpportunityAssessment } from "./contract";
import { extractJobRequirements } from "./requirements";
import { createCandidateEvidenceModel, CapabilityEvidence } from "./evidence";
import { evaluateEligibility } from "./eligibility";
import { evaluateMatch } from "./match";
import { evaluateIntent } from "./intent";
import { evaluateConfidence } from "./confidence";
import { evaluateRecommendation } from "./recommendation";

export function assessOpportunity(
  jobAd: {
    title: string;
    description: string;
    location?: string;
    company?: string;
    requiredSkills?: string[];
    preferredSkills?: string[];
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
    preferredKeywords?: string[];
    mustHaveKeywords?: string[];
    niceToHaveKeywords?: string[];
    excludedKeywords?: string[];
    targetIndustries?: string[];
    workingModelPreference?: "REMOTE" | "HYBRID" | "ON_SITE";
    capabilities?: Map<string, CapabilityEvidence>;
  }
): OpportunityAssessment {
  const inheritedCapabilities =
    candidateProfile?.capabilities instanceof Map
      ? Array.from(candidateProfile.capabilities.values())
          .filter((ev) => !ev.isTransferable)
          .map((ev) => ev.capability)
      : [];

  const candidateKeywords = Array.from(
    new Set([
      ...(candidateProfile?.skills || inheritedCapabilities),
      ...(candidateProfile?.qualifications || []),
      ...(candidateProfile?.preferredKeywords || []),
      ...(candidateProfile?.mustHaveKeywords || []),
      ...(candidateProfile?.niceToHaveKeywords || []),
    ])
  );

  // 1. Extract Structured Job Requirement Model
  const jobReqs = extractJobRequirements(
    jobAd.title,
    jobAd.description,
    jobAd.location || "Sweden",
    jobAd.company || "Employer",
    {
      candidateKeywords,
      structuredSkills: {
        required: jobAd.requiredSkills,
        preferred: jobAd.preferredSkills,
      },
    }
  );

  // 2. Build Candidate Evidence Model
  const candidate = createCandidateEvidenceModel(candidateProfile || {});

  // 3. Evaluate Eligibility Gate (Hard requirements)
  const eligibility = evaluateEligibility(jobReqs, candidate);

  // Enforce user-configured Exclude and Must-Have rules without hardcoding
  const jobTextLower = `${jobAd.title} ${jobAd.description} ${jobAd.company || ""}`.toLowerCase();
  for (const excluded of candidate.excludedKeywords) {
    const clean = excluded.trim();
    if (clean && jobTextLower.includes(clean.toLowerCase())) {
      eligibility.status = "DISCARDED";
      eligibility.blockers.push(`Excluded by user rule: ${clean}`);
      eligibility.reasons.push(`Matched excluded keyword: ${clean}`);
    }
  }

  for (const mustHave of candidate.mustHaveKeywords) {
    const clean = mustHave.trim();
    if (!clean) continue;
    const matchedInAd =
      jobTextLower.includes(clean.toLowerCase()) ||
      [...jobReqs.technologies.required, ...jobReqs.technologies.preferred].some((t) =>
        t.toLowerCase().includes(clean.toLowerCase())
      );
    if (!matchedInAd) {
      if (eligibility.status === "ELIGIBLE") {
        eligibility.status = "INELIGIBLE";
      }
      eligibility.blockers.push(`Missing user Must-Have criterion: ${clean}`);
    }
  }

  // 4. Evaluate Match Engine (5 weighted capability dimensions)
  const match = evaluateMatch(jobReqs, candidate);

  // 5. Evaluate Intent Engine (Separately calculated)
  const intent = evaluateIntent(jobReqs, candidate);

  // 6. Evaluate Confidence Assessment
  const confidence = evaluateConfidence(jobReqs, candidate, match);

  // 7. Evaluate Recommendation Engine (Primary vs Discovery vs Suppress)
  const recommendation = evaluateRecommendation(eligibility, match, intent, confidence);

  return {
    eligibility,
    match,
    intent,
    confidence,
    recommendation,
  };
}
