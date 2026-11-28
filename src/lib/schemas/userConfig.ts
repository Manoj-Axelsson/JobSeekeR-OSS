export type PivotMode = "REPLACE" | "ADD_TRACK";
export type RemotePolicy = "REQUIRED" | "ALLOWED" | "NO_REMOTE";
export type DiscoveryPolicy = "SHOW_SEPARATELY" | "STRICT_LOCAL_ONLY";

export interface UserSearchConfigCareerProfile {
  name?: string;
  headline: string;
  summary?: string;
  skills: string[];
  qualifications: string[];
  currentRoles?: string[];
  languages: string[];
  citizenships?: string[];
}

export interface UserSearchConfigProfileTrack {
  name: string;
  isPrimary?: boolean;
  targetOccupations: string[];
  targetIndustries?: string[];
  mustHave?: string[];
  prefer?: string[];
  niceToHave?: string[];
  exclude?: string[];
  explore?: string[];
  workModes?: string[];
  employmentPreferences?: string[];
  minMatchScore?: number;
}

export interface UserSearchConfigTerritory {
  name?: string;
  countries: string[];
  regions: string[];
  municipalities: string[];
  cities: string[];
  maxCommuteMinutes?: number;
  commuteMode?: string;
  remotePolicy: RemotePolicy;
  discoveryPolicy: DiscoveryPolicy;
}

export interface UserSearchConfigV1 {
  schemaVersion: "1.0";
  pivotMode: PivotMode;
  clearUnappliedFeed: boolean;
  triggerScan?: boolean;
  careerProfile: UserSearchConfigCareerProfile;
  searchProfiles: UserSearchConfigProfileTrack[];
  territory: UserSearchConfigTerritory;
}

export type ValidationResult =
  | { valid: true; data: UserSearchConfigV1 }
  | { valid: false; errors: string[] };

const VALID_REMOTE_POLICIES = new Set<RemotePolicy>(["REQUIRED", "ALLOWED", "NO_REMOTE"]);
const VALID_DISCOVERY_POLICIES = new Set<DiscoveryPolicy>([
  "SHOW_SEPARATELY",
  "STRICT_LOCAL_ONLY",
]);
const VALID_WORK_MODES = new Set(["REMOTE", "HYBRID", "ON_SITE"]);
const VALID_EMPLOYMENT_PREFS = new Set(["FULL_TIME", "PART_TIME", "CONTRACT", "FREELANCE"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeStringArray(
  value: unknown,
  fieldName: string,
  errors: string[],
  requiredField = false
): string[] {
  if (value === undefined || value === null) {
    if (requiredField) {
      errors.push(`${fieldName} is required and must be an array of strings.`);
    }
    return [];
  }
  if (!Array.isArray(value)) {
    errors.push(`${fieldName} must be an array of strings.`);
    return [];
  }

  const deduped = new Map<string, string>();
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    if (typeof item !== "string") {
      errors.push(`${fieldName}[${i}] must be a string.`);
      continue;
    }
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!deduped.has(key)) {
      deduped.set(key, trimmed);
    }
  }
  return Array.from(deduped.values());
}

/**
 * Validates and normalizes a portable per-user search configuration file (jobseeker-config.v1.json).
 * Enforces Sweden-only territory in Phase 1 and guarantees zero hardcoded profession defaults.
 */
export function validateUserSearchConfig(input: unknown): ValidationResult {
  const errors: string[] = [];

  if (!isRecord(input)) {
    return { valid: false, errors: ["Configuration must be a JSON object."] };
  }

  if (input.schemaVersion !== "1.0") {
    errors.push('schemaVersion must be "1.0".');
  }

  let pivotMode: PivotMode = "REPLACE";
  if (input.pivotMode !== undefined) {
    if (input.pivotMode !== "REPLACE" && input.pivotMode !== "ADD_TRACK") {
      errors.push('pivotMode must be either "REPLACE" or "ADD_TRACK".');
    } else {
      pivotMode = input.pivotMode;
    }
  }

  let clearUnappliedFeed = true;
  if (input.clearUnappliedFeed !== undefined) {
    if (typeof input.clearUnappliedFeed !== "boolean") {
      errors.push("clearUnappliedFeed must be a boolean.");
    } else {
      clearUnappliedFeed = input.clearUnappliedFeed;
    }
  }

  let triggerScan = false;
  if (input.triggerScan !== undefined) {
    if (typeof input.triggerScan !== "boolean") {
      errors.push("triggerScan must be a boolean.");
    } else {
      triggerScan = input.triggerScan;
    }
  }

  // Career Profile validation
  if (!isRecord(input.careerProfile)) {
    errors.push("careerProfile must be an object.");
  }
  const rawCp = isRecord(input.careerProfile) ? input.careerProfile : {};

  if (typeof rawCp.headline !== "string") {
    errors.push("careerProfile.headline must be a string.");
  }
  if (rawCp.name !== undefined && typeof rawCp.name !== "string") {
    errors.push("careerProfile.name must be a string when provided.");
  }
  if (rawCp.summary !== undefined && typeof rawCp.summary !== "string") {
    errors.push("careerProfile.summary must be a string when provided.");
  }

  const cpSkills = normalizeStringArray(rawCp.skills, "careerProfile.skills", errors, true);
  const cpQualifications = normalizeStringArray(
    rawCp.qualifications,
    "careerProfile.qualifications",
    errors,
    true
  );
  const cpCurrentRoles = normalizeStringArray(
    rawCp.currentRoles,
    "careerProfile.currentRoles",
    errors,
    false
  );
  const cpLanguages = normalizeStringArray(
    rawCp.languages,
    "careerProfile.languages",
    errors,
    false
  );
  const cpCitizenships = normalizeStringArray(
    rawCp.citizenships,
    "careerProfile.citizenships",
    errors,
    false
  );

  // Search Profiles validation
  if (!Array.isArray(input.searchProfiles) || input.searchProfiles.length === 0) {
    errors.push("searchProfiles must be a non-empty array.");
  }

  const validatedProfiles: UserSearchConfigProfileTrack[] = [];
  if (Array.isArray(input.searchProfiles)) {
    input.searchProfiles.forEach((track, idx) => {
      const prefix = `searchProfiles[${idx}]`;
      if (!isRecord(track)) {
        errors.push(`${prefix} must be an object.`);
        return;
      }

      const name = typeof track.name === "string" ? track.name.trim() : "";
      if (!name) {
        errors.push(`${prefix}.name is required and must be a non-empty string.`);
      }

      const targetOccupations = normalizeStringArray(
        track.targetOccupations,
        `${prefix}.targetOccupations`,
        errors,
        true
      );
      const targetIndustries = normalizeStringArray(
        track.targetIndustries,
        `${prefix}.targetIndustries`,
        errors
      );
      const mustHave = normalizeStringArray(track.mustHave, `${prefix}.mustHave`, errors);
      const prefer = normalizeStringArray(track.prefer, `${prefix}.prefer`, errors);
      const niceToHave = normalizeStringArray(track.niceToHave, `${prefix}.niceToHave`, errors);
      const exclude = normalizeStringArray(track.exclude, `${prefix}.exclude`, errors);
      const explore = normalizeStringArray(track.explore, `${prefix}.explore`, errors);
      const workModes = normalizeStringArray(track.workModes, `${prefix}.workModes`, errors);
      const employmentPreferences = normalizeStringArray(
        track.employmentPreferences,
        `${prefix}.employmentPreferences`,
        errors
      );

      for (const wm of workModes) {
        if (!VALID_WORK_MODES.has(wm)) {
          errors.push(`${prefix}.workModes contains invalid value "${wm}".`);
        }
      }
      for (const ep of employmentPreferences) {
        if (!VALID_EMPLOYMENT_PREFS.has(ep)) {
          errors.push(`${prefix}.employmentPreferences contains invalid value "${ep}".`);
        }
      }

      if (targetOccupations.length === 0 && prefer.length === 0) {
        errors.push(
          `${prefix} must specify at least one item in targetOccupations or prefer.`
        );
      }

      let minMatchScore = 40;
      if (track.minMatchScore !== undefined) {
        if (
          typeof track.minMatchScore !== "number" ||
          Number.isNaN(track.minMatchScore) ||
          track.minMatchScore < 0 ||
          track.minMatchScore > 100
        ) {
          errors.push(`${prefix}.minMatchScore must be a number between 0 and 100.`);
        } else {
          minMatchScore = Math.round(track.minMatchScore);
        }
      }

      if (track.isPrimary !== undefined && typeof track.isPrimary !== "boolean") {
        errors.push(`${prefix}.isPrimary must be a boolean.`);
      }

      validatedProfiles.push({
        name,
        isPrimary: typeof track.isPrimary === "boolean" ? track.isPrimary : idx === 0,
        targetOccupations,
        targetIndustries,
        mustHave,
        prefer,
        niceToHave,
        exclude,
        explore,
        workModes: workModes.length > 0 ? workModes : ["HYBRID", "REMOTE", "ON_SITE"],
        employmentPreferences:
          employmentPreferences.length > 0 ? employmentPreferences : ["FULL_TIME", "CONTRACT"],
        minMatchScore,
      });
    });
  }

  // Ensure exactly one primary track when multiple tracks are provided
  if (validatedProfiles.length > 0 && !validatedProfiles.some((p) => p.isPrimary)) {
    validatedProfiles[0].isPrimary = true;
  }

  // Territory validation (Phase 1 strictly Sweden "SE")
  if (input.territory !== undefined && !isRecord(input.territory)) {
    errors.push("territory must be an object when provided.");
  }
  const rawTerritory = isRecord(input.territory) ? input.territory : {};

  if (rawTerritory.name !== undefined && typeof rawTerritory.name !== "string") {
    errors.push("territory.name must be a string when provided.");
  }

  const rawCountries = normalizeStringArray(
    rawTerritory.countries,
    "territory.countries",
    errors,
    false
  );
  const normalizedCountries =
    rawCountries.length > 0 ? rawCountries.map((c) => c.toUpperCase()) : ["SE"];
  const invalidCountries = normalizedCountries.filter((c) => c !== "SE");
  if (invalidCountries.length > 0) {
    errors.push(
      `Phase 1 supports Sweden ("SE") territory only. Unsupported countries: ${invalidCountries.join(", ")}.`
    );
  }

  const regions = normalizeStringArray(rawTerritory.regions, "territory.regions", errors);
  const municipalities = normalizeStringArray(
    rawTerritory.municipalities,
    "territory.municipalities",
    errors
  );
  const cities = normalizeStringArray(rawTerritory.cities, "territory.cities", errors);

  let remotePolicy: RemotePolicy = "ALLOWED";
  if (rawTerritory.remotePolicy !== undefined) {
    if (
      typeof rawTerritory.remotePolicy !== "string" ||
      !VALID_REMOTE_POLICIES.has(rawTerritory.remotePolicy as RemotePolicy)
    ) {
      errors.push('territory.remotePolicy must be "REQUIRED", "ALLOWED", or "NO_REMOTE".');
    } else {
      remotePolicy = rawTerritory.remotePolicy as RemotePolicy;
    }
  }

  let discoveryPolicy: DiscoveryPolicy = "SHOW_SEPARATELY";
  if (rawTerritory.discoveryPolicy !== undefined) {
    if (
      typeof rawTerritory.discoveryPolicy !== "string" ||
      !VALID_DISCOVERY_POLICIES.has(rawTerritory.discoveryPolicy as DiscoveryPolicy)
    ) {
      errors.push('territory.discoveryPolicy must be "SHOW_SEPARATELY" or "STRICT_LOCAL_ONLY".');
    } else {
      discoveryPolicy = rawTerritory.discoveryPolicy as DiscoveryPolicy;
    }
  }

  let maxCommuteMinutes = 60;
  if (rawTerritory.maxCommuteMinutes !== undefined) {
    if (
      typeof rawTerritory.maxCommuteMinutes !== "number" ||
      rawTerritory.maxCommuteMinutes < 0 ||
      rawTerritory.maxCommuteMinutes > 480
    ) {
      errors.push("territory.maxCommuteMinutes must be a number between 0 and 480.");
    } else {
      maxCommuteMinutes = Math.round(rawTerritory.maxCommuteMinutes);
    }
  }

  const commuteMode =
    typeof rawTerritory.commuteMode === "string" && rawTerritory.commuteMode.trim()
      ? rawTerritory.commuteMode.trim()
      : "PUBLIC_TRANSIT";

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      schemaVersion: "1.0",
      pivotMode,
      clearUnappliedFeed,
      triggerScan,
      careerProfile: {
        name: typeof rawCp.name === "string" ? rawCp.name.trim() : undefined,
        headline: (rawCp.headline as string).trim(),
        summary: typeof rawCp.summary === "string" ? rawCp.summary.trim() : "",
        skills: cpSkills,
        qualifications: cpQualifications,
        currentRoles: cpCurrentRoles,
        languages: cpLanguages,
        citizenships: cpCitizenships,
      },
      searchProfiles: validatedProfiles,
      territory: {
        name:
          typeof rawTerritory.name === "string" && rawTerritory.name.trim()
            ? rawTerritory.name.trim()
            : "Sweden Territory",
        countries: ["SE"],
        regions,
        municipalities,
        cities,
        maxCommuteMinutes,
        commuteMode,
        remotePolicy,
        discoveryPolicy,
      },
    },
  };
}

/**
 * Generates an empty, domain-agnostic Sweden Phase 1 configuration template with zero hardcoded profession defaults.
 */
export function createBlankUserConfigTemplate(): UserSearchConfigV1 {
  return {
    schemaVersion: "1.0",
    pivotMode: "REPLACE",
    clearUnappliedFeed: true,
    triggerScan: false,
    careerProfile: {
      headline: "",
      summary: "",
      skills: [],
      qualifications: [],
      currentRoles: [],
      languages: [],
    },
    searchProfiles: [
      {
        name: "Primary Search",
        isPrimary: true,
        targetOccupations: [""],
        targetIndustries: [],
        mustHave: [],
        prefer: [],
        niceToHave: [],
        exclude: [],
        explore: [],
        workModes: ["ON_SITE", "HYBRID", "REMOTE"],
        employmentPreferences: ["FULL_TIME"],
        minMatchScore: 40,
      },
    ],
    territory: {
      name: "Sweden Territory",
      countries: ["SE"],
      regions: [],
      municipalities: [],
      cities: [],
      maxCommuteMinutes: 60,
      commuteMode: "PUBLIC_TRANSIT",
      remotePolicy: "ALLOWED",
      discoveryPolicy: "SHOW_SEPARATELY",
    },
  };
}
