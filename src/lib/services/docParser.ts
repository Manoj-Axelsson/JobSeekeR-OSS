import { db } from "../db";

export interface ParsedDocumentResult {
  id: string;
  filename: string;
  fileType: string;
  extractedText: string;
  extractedSkills: string[];
  uploadedAt: Date;
}

export interface ParseDocumentOptions {
  knownKeywords?: string[];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsKeyword(textLower: string, keyword: string): boolean {
  const kw = keyword.trim().toLowerCase();
  if (!kw) return false;
  if (/[^a-z0-9äöå]/i.test(kw) || kw.length >= 4) {
    const pattern = new RegExp(`(?:^|[^a-z0-9äöå])${escapeRegExp(kw)}(?:$|[^a-z0-9äöå])`, "i");
    return pattern.test(textLower);
  }
  const pattern = new RegExp(`(?:^|\\b)${escapeRegExp(kw)}(?:\\b|$)`, "i");
  return pattern.test(textLower);
}

function splitSkillList(rawSegment: string): string[] {
  const cleaned = rawSegment
    .replace(/\band\b|\boch\b/gi, ",")
    .replace(/[•|;/]/g, ",");

  const items: string[] = [];
  for (const part of cleaned.split(",")) {
    const trimmed = part
      .trim()
      .replace(/^[\-\*\s]+/, "")
      .replace(/[.!?]+$/, "")
      .trim();
    if (!trimmed) continue;
    if (trimmed.length < 2 || trimmed.length > 65) continue;
    // Skip full narrative sentences (more than 6 words without being a named qualification/tool)
    if (trimmed.split(/\s+/).length > 6) continue;
    items.push(trimmed);
  }
  return items;
}

/**
 * Domain-agnostic extraction of skills, software/tools, and qualifications from CV/certificate text.
 * Matches both user-declared keywords and structured EN/SV CV sections/phrases with zero domain hardcoding.
 */
export function extractDocumentCompetencies(
  extractedText: string,
  knownKeywords: string[] = []
): string[] {
  const textLower = extractedText.toLowerCase();
  const seenLower = new Map<string, string>();

  const addSkill = (raw: string) => {
    const normalized = raw.trim();
    if (!normalized) return;
    const key = normalized.toLowerCase();
    if (!seenLower.has(key)) {
      seenLower.set(key, normalized);
    }
  };

  // 1. Match user-declared or profile-configured keywords (e.g. ScaffCalc, SolidWorks, certifications)
  for (const kw of knownKeywords) {
    if (kw && containsKeyword(textLower, kw)) {
      addSkill(kw);
    }
  }

  // 2. Match natural-language competence/tool/qualification clauses in English & Swedish
  const clauseRegexes = [
    /(?:experienced\s+with|proficient\s+in|skilled\s+in|expertise\s+in|certified\s+in|familiar\s+with|working\s+knowledge\s+of|background\s+in|content\s+with|tools\s+include)\s+([^.\n!?]{2,260})/gi,
    /(?:erfarenhet\s+av|kunskaper\s+inom|kunskaper\s+i|behörig\s+för|certifierad\s+inom|verktyg\s+som)\s+([^.\n!?]{2,260})/gi,
  ];

  for (const regex of clauseRegexes) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(extractedText)) !== null) {
      const items = splitSkillList(match[1]);
      for (const item of items) {
        addSkill(item);
      }
    }
  }

  // 3. Match labeled CV headings / sections in EN & SV
  const headingLineRegex =
    /^(?:skills|technical\s+skills|core\s+competencies|competencies|tools|software|programs|qualifications|certifications|certificates|licenses|kompetenser|färdigheter|verktyg|programvara|kvalifikationer|certifikat|utbildning|behörigheter|körkort)\s*[:\-–]\s*(.+)$/gim;

  let headingMatch: RegExpExecArray | null;
  while ((headingMatch = headingLineRegex.exec(extractedText)) !== null) {
    const items = splitSkillList(headingMatch[1]);
    for (const item of items) {
      addSkill(item);
    }
  }

  return Array.from(seenLower.values());
}

/**
 * Extract text and technical competencies from uploaded CVs and Certificate documents.
 */
export async function parseAndSaveDocument(
  filename: string,
  buffer: Buffer,
  fileType: "CV" | "CERTIFICATE" | "COVER_LETTER" | "PIVOT_CV" = "CV",
  userAccountId?: string | null,
  options?: ParseDocumentOptions
): Promise<ParsedDocumentResult> {
  let extractedText = "";

  if (filename.toLowerCase().endsWith(".pdf")) {
    try {
      // Dynamic ESM import to handle optional node module gracefully
      const pdfModule = (await import("pdf-parse")) as unknown as {
        default?: (buf: Buffer) => Promise<{ text?: string }>;
      } & ((buf: Buffer) => Promise<{ text?: string }>);
      const pdfParse = typeof pdfModule.default === "function" ? pdfModule.default : pdfModule;
      const pdfData = await pdfParse(buffer);
      extractedText = pdfData.text || "";
    } catch {
      // Fallback text extraction if PDF parser is unavailable or encounters binary format
      extractedText = buffer.toString("utf-8");
    }
  } else {
    extractedText = buffer.toString("utf-8");
  }

  const extractedSkills = extractDocumentCompetencies(extractedText, options?.knownKeywords || []);

  // Save to PostgreSQL database
  const docRecord = await db.userDocument.create({
    data: {
      userAccountId: userAccountId || null,
      filename,
      fileType,
      extractedText,
      extractedSkills: JSON.stringify(extractedSkills),
    },
  });

  return {
    id: docRecord.id,
    filename: docRecord.filename,
    fileType: docRecord.fileType,
    extractedText: docRecord.extractedText,
    extractedSkills,
    uploadedAt: docRecord.uploadedAt,
  };
}
