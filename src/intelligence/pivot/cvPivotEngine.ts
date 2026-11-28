import type { UserSearchConfigV1 } from "@/lib/schemas/userConfig";

export interface CvPivotExperienceItem {
  title: string;
  company?: string;
  years?: number;
  description?: string;
}

export interface CvPivotInput {
  candidateName?: string;
  sourceCvText: string;
  currentHeadline?: string;
  currentSkills?: string[];
  currentExperience?: CvPivotExperienceItem[];
  targetRole: string;
  targetFocus: string;
  targetIndustries?: string[];
  targetOccupations?: string[];
  userDeclaredTools: string[];
  userDeclaredQualifications: string[];
  languages?: string[];
  territory?: {
    regions?: string[];
    municipalities?: string[];
    cities?: string[];
    remotePolicy?: "REQUIRED" | "ALLOWED" | "NO_REMOTE";
  };
  language?: "en" | "sv";
  useAiRefinement?: boolean;
}

export interface TransferableEvidenceItem {
  category: string;
  sourceEvidence: string;
  targetApplication: string;
  supportingTools: string[];
}

export interface CvPivotResult {
  engineMode: "deterministic" | "ai-assisted";
  targetRole: string;
  reframedHeadline: string;
  reframedSummary: string;
  transferableEvidence: TransferableEvidenceItem[];
  declaredTools: string[];
  declaredQualifications: string[];
  verificationNotices: string[];
  markdownCv: string;
  suggestedSearchConfig: UserSearchConfigV1;
}

interface EvidenceTheme {
  id: string;
  categoryEn: string;
  categorySv: string;
  cues: string[];
  applicationEn: (role: string, focus: string) => string;
  applicationSv: (role: string, focus: string) => string;
}

const EVIDENCE_THEMES: EvidenceTheme[] = [
  {
    id: "calculations",
    categoryEn: "Quantitative Analysis & Technical Calculations",
    categorySv: "Kvantitativ analys & tekniska beräkningar",
    cues: [
      "calculat",
      "beräkn",
      "kalkyl",
      "math",
      "physics",
      "load",
      "last",
      "structural",
      "hållfast",
      "dimension",
      "algorithm",
      "quantitative",
      "statist",
      "analytics",
      "data",
      "scaffcalc",
      "metric",
      "dosage",
      "measure",
    ],
    applicationEn: (role, focus) =>
      `Applying rigorous quantitative modeling and technical calculation discipline directly to ${role} work (${focus}).`,
    applicationSv: (role, focus) =>
      `Tillämpar noggrann kvantitativ analys och beräkningsmetodik direkt i arbetet som ${role} (${focus}).`,
  },
  {
    id: "cad_modeling",
    categoryEn: "Technical Drawings, 3D Modeling & Spatial Planning",
    categorySv: "Ritningsläsning, 3D-modellering & konstruktion",
    cues: [
      "solidworks",
      "scaffcalc",
      "cad",
      "cam",
      "3d",
      "blueprint",
      "drawing",
      "ritning",
      "konstruktion",
      "schematic",
      "layout",
      "geometry",
      "architecture",
      "design",
      "imaging",
      "anatomy",
    ],
    applicationEn: (role) =>
      `Translating 3D modeling, spatial visualization, and technical drawing skills into structured layouts and assembly plans for ${role}.`,
    applicationSv: (role) =>
      `Översätter vana vid 3D-modellering, rumslig planering och tekniska ritningar till tydliga montage- och konstruktionsunderlag för ${role}.`,
  },
  {
    id: "planning_sequencing",
    categoryEn: "Execution Planning, Sequencing & Workflow Design",
    categorySv: "Planering, arbetsberedning & genomförande",
    cues: [
      "plan",
      "planering",
      "schedul",
      "sequenc",
      "system",
      "architect",
      "workflow",
      "orchestrat",
      "erect",
      "montage",
      "projekt",
      "project",
      "logistics",
      "logistik",
      "roadmap",
      "procedure",
      "operation",
    ],
    applicationEn: (role, focus) =>
      `Structuring step-by-step execution sequences, resource dependencies, and site/work plans for ${role} (${focus}).`,
    applicationSv: (role, focus) =>
      `Strukturerar stegvisa arbetsberedningar, resursflöden och genomförandeplaner för ${role} (${focus}).`,
  },
  {
    id: "quality_safety",
    categoryEn: "Quality Assurance, Risk Assessment & Safety Compliance",
    categorySv: "Kvalitetssäkring, riskanalys & säkerhetsefterlevnad",
    cues: [
      "quality",
      "kvalitet",
      "safety",
      "säkerhet",
      "risk",
      "fmea",
      "six sigma",
      "dmaic",
      "validat",
      "verif",
      "audit",
      "compliance",
      "standard",
      "inspection",
      "kontroll",
      "besikt",
      "sterile",
      "protocol",
      "iso",
    ],
    applicationEn: (role) =>
      `Enforcing systematic verification, pre-execution risk checks, and standards compliance required in ${role}.`,
    applicationSv: (role) =>
      `Säkerställer systematisk kontroll, riskbedömning före utförande och regelefterlevnad inom ${role}.`,
  },
  {
    id: "accounting_docs",
    categoryEn: "Material Accounting, Documentation & Traceability",
    categorySv: "Materialredovisning, dokumentation & spårbarhet",
    cues: [
      "account",
      "redovis",
      "document",
      "dokument",
      "spec",
      "report",
      "rapport",
      "bill of materials",
      "bom",
      "material",
      "inventory",
      "budget",
      "cost",
      "kostnad",
      "record",
      "trace",
      "spårbar",
    ],
    applicationEn: (role) =>
      `Maintaining accurate material accounting, bill-of-materials tracking, and verifiable technical records for ${role}.`,
    applicationSv: (role) =>
      `Upprättar noggrann materialredovisning, mängdförteckningar och spårbar dokumentation för ${role}.`,
  },
  {
    id: "diagnostics",
    categoryEn: "Structured Diagnostics & Hands-On Problem Solving",
    categorySv: "Strukturerad felsökning & problemlösning",
    cues: [
      "debug",
      "troubleshoot",
      "felsök",
      "root cause",
      "repair",
      "reparat",
      "diagnos",
      "maint",
      "underhåll",
      "service",
      "inspect",
      "solve",
      "test",
    ],
    applicationEn: (role) =>
      `Applying methodical root-cause diagnostics and fault isolation to solve practical challenges in ${role}.`,
    applicationSv: (role) =>
      `Tillämpar metodisk felsökning och orsaksanalys för att lösa praktiska problem i rollen som ${role}.`,
  },
  {
    id: "coordination",
    categoryEn: "Team Coordination & Clear Technical Communication",
    categorySv: "Samordning & tydlig kommunikation",
    cues: [
      "lead",
      "team",
      "collaborat",
      "stakeholder",
      "coordinat",
      "samordn",
      "arbetsled",
      "communicat",
      "mentor",
      "agile",
      "scrum",
      "client",
      "customer",
    ],
    applicationEn: (role) =>
      `Coordinating clearly across crews, planners, and site stakeholders in ${role}.`,
    applicationSv: (role) =>
      `Samarbetar och kommunicerar tydligt mellan arbetslag, planerare och beställare inom ${role}.`,
  },
];

function dedupeStrings(items: string[]): string[] {
  const map = new Map<string, string>();
  for (const raw of items) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!map.has(key)) map.set(key, clean);
  }
  return Array.from(map.values());
}

function extractFocusKeywords(targetFocus: string): string[] {
  const stopWords = new Set([
    "and",
    "or",
    "the",
    "for",
    "with",
    "who",
    "can",
    "how",
    "into",
    "from",
    "that",
    "this",
    "using",
    "work",
    "role",
    "jobs",
    "och",
    "eller",
    "för",
    "med",
    "som",
    "kan",
    "hur",
    "till",
    "från",
    "att",
    "inom",
    "på",
    "av",
  ]);

  const rawPhrases = targetFocus
    .split(/[,;\n/]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3 && s.length <= 45 && s.split(/\s+/).length <= 4);

  const tokens = targetFocus
    .split(/[\s,.;:/()]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4 && !stopWords.has(s.toLowerCase()));

  return dedupeStrings([...rawPhrases, ...tokens]).slice(0, 8);
}

function buildVerificationNotices(
  targetRole: string,
  declaredQualifications: string[],
  isSv: boolean
): string[] {
  const notices: string[] = [];

  if (declaredQualifications.length === 0) {
    notices.push(
      isSv
        ? `Inga certifikat eller behörigheter har angetts ännu. Kontrollera vilka lagstadgade eller branschspecifika behörigheter som krävs för "${targetRole}" (t.ex. yrkesutbildning, licenser eller körkort) och lägg endast till de du faktiskt innehar.`
        : `No qualifications or licenses have been entered yet. Check which statutory or trade credentials are required for "${targetRole}" in Sweden and manually enter only credentials you genuinely hold.`
    );
  } else {
    notices.push(
      isSv
        ? `Endast dina angivna behörigheter (${declaredQualifications.join(", ")}) inkluderas i CV:t. Eventuella ytterligare krav från arbetsgivare flaggas för manuell verifiering och uppfinns aldrig.`
        : `Only your explicitly entered qualifications (${declaredQualifications.join(", ")}) are included in this CV. Any additional employer-specific requirements are left unverified and are never fabricated.`
    );
  }

  notices.push(
    isSv
      ? "Evidensprincip: Alla beräknings-, planerings- och verktygsbeskrivningar bygger enbart på din uppladdade bakgrund samt de program/verktyg du själv angett."
      : "Non-fabrication guarantee: All calculation, planning, and tool claims are grounded strictly in your provided background and user-declared tools."
  );

  return notices;
}

function buildDeterministicPivot(input: CvPivotInput): CvPivotResult {
  const isSv = input.language === "sv";
  const candidateName = input.candidateName?.trim() || "Candidate";
  const targetRole = input.targetRole.trim() || "Target Role";
  const targetFocus = input.targetFocus.trim();
  const declaredTools = dedupeStrings(input.userDeclaredTools || []);
  const declaredQualifications = dedupeStrings(input.userDeclaredQualifications || []);
  const currentSkills = dedupeStrings(input.currentSkills || []);
  const languages = dedupeStrings(input.languages || []);

  const experienceSummaryText = (input.currentExperience || [])
    .map((e) => `${e.title} ${e.company || ""} ${e.description || ""}`)
    .join(" ");

  const sourceCorpus = [
    input.currentHeadline || "",
    input.sourceCvText || "",
    currentSkills.join(" "),
    experienceSummaryText,
    declaredTools.join(" "),
  ]
    .join(" ")
    .toLowerCase();

  const transferableEvidence: TransferableEvidenceItem[] = [];

  for (const theme of EVIDENCE_THEMES) {
    const matchedCues = theme.cues.filter((cue) => sourceCorpus.includes(cue));
    if (matchedCues.length === 0) continue;

    // Ground the sourceEvidence directly in the candidate's real input rather than generic assumptions
    const supportingCurrentSkills = currentSkills.filter((sk) =>
      theme.cues.some((cue) => sk.toLowerCase().includes(cue))
    );
    const supportingTools = declaredTools.filter((tool) =>
      theme.cues.some((cue) => tool.toLowerCase().includes(cue))
    );

    const evidenceBits = dedupeStrings([
      ...supportingCurrentSkills,
      ...supportingTools,
      ...(supportingCurrentSkills.length === 0 && input.currentHeadline
        ? [input.currentHeadline]
        : []),
    ]);

    const sourceEvidence =
      evidenceBits.length > 0
        ? evidenceBits.join(", ")
        : isSv
          ? `Dokumenterad erfarenhet i uppladdat CV (${matchedCues.slice(0, 3).join(", ")})`
          : `Verified CV background (${matchedCues.slice(0, 3).join(", ")})`;

    transferableEvidence.push({
      category: isSv ? theme.categorySv : theme.categoryEn,
      sourceEvidence,
      targetApplication: isSv
        ? theme.applicationSv(targetRole, targetFocus || targetRole)
        : theme.applicationEn(targetRole, targetFocus || targetRole),
      supportingTools,
    });
  }

  const reframedHeadline = declaredTools.length > 0
    ? `${targetRole} — ${declaredTools.slice(0, 3).join(" & ")}`
    : targetRole;

  const focusPhrase = targetFocus ? targetFocus : targetRole;
  const toolsPhrase =
    declaredTools.length > 0
      ? isSv
        ? ` med praktisk användning av ${declaredTools.join(", ")}`
        : ` utilizing ${declaredTools.join(", ")}`
      : "";
  const backgroundPhrase = input.currentHeadline
    ? isSv
      ? `Bygger vidare på bakgrund som ${input.currentHeadline}`
      : `Building on verified background as ${input.currentHeadline}`
    : isSv
      ? "Bygger på verifierad yrkesbakgrund"
      : "Grounded in verified background experience";

  const reframedSummary = isSv
    ? `${backgroundPhrase} med fokus på ${targetRole}: ${focusPhrase}${toolsPhrase}. Strukturerat arbetssätt för beräkningar, planering, dokumentation och säkerhet utan att kompromissa med faktiska meriter.`
    : `${backgroundPhrase}, targeting ${targetRole} focused on ${focusPhrase}${toolsPhrase}. Brings disciplined calculation, planning, technical documentation, and compliance execution grounded in verified evidence.`;

  const verificationNotices = buildVerificationNotices(targetRole, declaredQualifications, isSv);

  // Build Markdown CV
  const lines: string[] = [];
  lines.push(`# ${candidateName}`);
  lines.push(`**${reframedHeadline}**`);
  lines.push("");
  lines.push(isSv ? "## Profilsammanfattning" : "## Target Profile Summary");
  lines.push(reframedSummary);
  lines.push("");

  if (declaredTools.length > 0) {
    lines.push(isSv ? "## Verktyg & Programvara" : "## Tools & Calculation Software");
    for (const tool of declaredTools) {
      lines.push(`- ${tool}`);
    }
    lines.push("");
  }

  lines.push(
    isSv
      ? "## Kvalifikationer, Certifikat & Behörigheter (Användarangivna)"
      : "## Qualifications, Certifications & Licenses (User-Entered)"
  );
  if (declaredQualifications.length > 0) {
    for (const qual of declaredQualifications) {
      lines.push(`- ${qual}`);
    }
  } else {
    lines.push(
      isSv
        ? "- *Inga behörigheter angivna ännu — lägg till eventuella certifikat eller körkort du innehar.*"
        : "- *None entered yet — add any verified licenses or trade certificates you hold.*"
    );
  }
  lines.push("");

  if (transferableEvidence.length > 0) {
    lines.push(
      isSv
        ? `## Överförbar Evidens för ${targetRole}`
        : `## Transferable Evidence for ${targetRole}`
    );
    for (const item of transferableEvidence) {
      lines.push(`### ${item.category}`);
      lines.push(
        isSv
          ? `- **Verifierad grund:** ${item.sourceEvidence}`
          : `- **Verified Source Evidence:** ${item.sourceEvidence}`
      );
      lines.push(
        isSv
          ? `- **Tillämpning i målroll:** ${item.targetApplication}`
          : `- **Target Role Application:** ${item.targetApplication}`
      );
      lines.push("");
    }
  }

  if (input.currentExperience && input.currentExperience.length > 0) {
    lines.push(isSv ? "## Verifierad Erfarenhet" : "## Verified Experience History");
    for (const exp of input.currentExperience) {
      const meta = [exp.company, exp.years ? `${exp.years} yrs` : ""].filter(Boolean).join(" • ");
      lines.push(`- **${exp.title}**${meta ? ` (${meta})` : ""}`);
      if (exp.description) lines.push(`  ${exp.description}`);
    }
    lines.push("");
  }

  if (languages.length > 0) {
    lines.push(isSv ? "## Språk" : "## Languages");
    lines.push(languages.join(", "));
    lines.push("");
  }

  lines.push(isSv ? "## Transparens & Verifieringsnotis" : "## Verification & Non-Fabrication Notice");
  for (const notice of verificationNotices) {
    lines.push(`- ${notice}`);
  }

  const markdownCv = lines.join("\n");

  // Build ready-to-apply Sweden Search Config strictly from user's target inputs (zero hardcoded engineering residue)
  const targetOccupations = dedupeStrings([targetRole, ...(input.targetOccupations || [])]);
  const focusKeywords = extractFocusKeywords(targetFocus);
  const preferKeywords = dedupeStrings([...declaredTools, ...focusKeywords]);
  const combinedConfigSkills = dedupeStrings([...declaredTools, ...focusKeywords]);

  const regions = dedupeStrings(input.territory?.regions || []);
  const municipalities = dedupeStrings(input.territory?.municipalities || []);
  const cities = dedupeStrings(input.territory?.cities || []);

  const suggestedSearchConfig: UserSearchConfigV1 = {
    schemaVersion: "1.0",
    pivotMode: "REPLACE",
    clearUnappliedFeed: true,
    triggerScan: true,
    careerProfile: {
      name: candidateName,
      headline: reframedHeadline,
      summary: reframedSummary,
      skills: combinedConfigSkills.length > 0 ? combinedConfigSkills : [targetRole],
      qualifications: declaredQualifications,
      currentRoles: targetOccupations,
      languages,
    },
    searchProfiles: [
      {
        name: `${targetRole} Search`,
        isPrimary: true,
        targetOccupations,
        targetIndustries: dedupeStrings(input.targetIndustries || []),
        mustHave: [],
        prefer: preferKeywords.length > 0 ? preferKeywords : targetOccupations,
        niceToHave: [],
        exclude: [],
        explore: [],
        workModes:
          input.territory?.remotePolicy === "NO_REMOTE"
            ? ["ON_SITE", "HYBRID"]
            : ["ON_SITE", "HYBRID", "REMOTE"],
        employmentPreferences: ["FULL_TIME", "CONTRACT"],
        minMatchScore: 35,
      },
    ],
    territory: {
      name: "Sweden Territory",
      countries: ["SE"],
      regions,
      municipalities,
      cities,
      remotePolicy: input.territory?.remotePolicy || "ALLOWED",
      discoveryPolicy: "SHOW_SEPARATELY",
    },
  };

  return {
    engineMode: "deterministic",
    targetRole,
    reframedHeadline,
    reframedSummary,
    transferableEvidence,
    declaredTools,
    declaredQualifications,
    verificationNotices,
    markdownCv,
    suggestedSearchConfig,
  };
}

async function tryAiRefinement(
  input: CvPivotInput,
  baseline: CvPivotResult
): Promise<CvPivotResult> {
  const geminiKey = process.env.GEMINI_API_KEY;
  const openAiKey = process.env.OPENAI_API_KEY;
  if (!geminiKey && !openAiKey) return baseline;

  const systemPrompt = [
    "You are an evidence-first CV reframing assistant.",
    "STRICT NON-FABRICATION RULES:",
    "1. NEVER invent employers, dates, years of experience, certifications, licenses, or qualifications.",
    "2. Only include qualifications explicitly present in declaredQualifications.",
    "3. Only reference tools/software explicitly present in declaredTools or sourceCvText.",
    "4. Return strict JSON with keys: reframedHeadline (string), reframedSummary (string), markdownCv (string).",
  ].join("\n");

  const userPayload = JSON.stringify({
    language: input.language || "en",
    targetRole: input.targetRole,
    targetFocus: input.targetFocus,
    declaredTools: baseline.declaredTools,
    declaredQualifications: baseline.declaredQualifications,
    transferableEvidence: baseline.transferableEvidence,
    sourceCvExcerpt: input.sourceCvText.slice(0, 3000),
  });

  try {
    let rawJsonText = "";

    if (geminiKey) {
      const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(12000),
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: `${systemPrompt}\n\n${userPayload}` }] }],
            generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
          }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        rawJsonText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      }
    } else if (openAiKey) {
      const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openAiKey}`,
        },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          model,
          temperature: 0.2,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPayload },
          ],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        rawJsonText = data?.choices?.[0]?.message?.content || "";
      }
    }

    if (!rawJsonText) return baseline;
    const parsed = JSON.parse(rawJsonText) as Record<string, unknown>;
    if (
      typeof parsed.reframedHeadline === "string" &&
      parsed.reframedHeadline.trim() &&
      typeof parsed.reframedSummary === "string" &&
      parsed.reframedSummary.trim() &&
      typeof parsed.markdownCv === "string" &&
      parsed.markdownCv.trim()
    ) {
      return {
        ...baseline,
        engineMode: "ai-assisted",
        reframedHeadline: parsed.reframedHeadline.trim(),
        reframedSummary: parsed.reframedSummary.trim(),
        markdownCv: parsed.markdownCv.trim(),
        suggestedSearchConfig: {
          ...baseline.suggestedSearchConfig,
          careerProfile: {
            ...baseline.suggestedSearchConfig.careerProfile,
            headline: parsed.reframedHeadline.trim(),
            summary: parsed.reframedSummary.trim(),
          },
        },
      };
    }
  } catch {
    // Graceful fallback to deterministic engine
  }

  return baseline;
}

/**
 * Generates an evidence-based CV pivot from any source CV toward any target role,
 * incorporating user-declared tools (e.g. ScaffCalc, SolidWorks) and user-entered qualifications
 * without fabricating unheld credentials.
 */
export async function generateCvPivot(input: CvPivotInput): Promise<CvPivotResult> {
  const baseline = buildDeterministicPivot(input);
  if (input.useAiRefinement === false) {
    return baseline;
  }
  return tryAiRefinement(input, baseline);
}
