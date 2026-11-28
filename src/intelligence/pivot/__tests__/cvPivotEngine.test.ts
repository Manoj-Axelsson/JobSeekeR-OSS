import { describe, it, expect } from "vitest";
import { generateCvPivot } from "../cvPivotEngine";
import { validateUserSearchConfig } from "@/lib/schemas/userConfig";

describe("Evidence-Based CV Pivot Engine (Any-to-Any Career Transition)", () => {
  it("converts a Systems Developer CV into a Scaffolder Planner CV using ScaffCalc and SolidWorks without fabricating qualifications", async () => {
    const devCvText = `
      Systems Developer & Software Architect with 8 years of experience.
      Experienced with systems architecture, structural load calculation algorithms,
      3D CAD modeling, risk analysis (FMEA), validation & verification, BOM documentation,
      and cross-team project planning.
    `;

    const result = await generateCvPivot({
      candidateName: "Manoj Axelsson",
      sourceCvText: devCvText,
      currentHeadline: "Systems Developer & Programmer",
      currentSkills: [
        "Systems Architecture",
        "Load Calculation Algorithms",
        "FMEA Risk Analysis",
        "Project Planning",
        "Technical Documentation",
      ],
      targetRole: "Scaffolder Planner / Ställningsbyggare",
      targetOccupations: ["Ställningsbyggare", "Ställningsplanerare", "Ställningsmontör"],
      targetFocus:
        "Load calculations, erection planning, and accounting for scaffolding plans",
      userDeclaredTools: ["ScaffCalc", "SolidWorks"],
      userDeclaredQualifications: ["B-körkort"],
      territory: {
        regions: ["Östergötland"],
        cities: ["Linköping", "Norrköping"],
        remotePolicy: "NO_REMOTE",
      },
      language: "en",
      useAiRefinement: false,
    });

    expect(result.engineMode).toBe("deterministic");
    expect(result.declaredTools).toEqual(["ScaffCalc", "SolidWorks"]);
    expect(result.declaredQualifications).toEqual(["B-körkort"]);

    // Verify real transferable evidence was surfaced from the source CV
    expect(result.transferableEvidence.length).toBeGreaterThanOrEqual(4);
    expect(result.markdownCv).toContain("ScaffCalc");
    expect(result.markdownCv).toContain("SolidWorks");
    expect(result.markdownCv).toContain("B-körkort");

    // Non-fabrication guarantee: unentered statutory scaffolding credentials must NOT be falsely claimed
    expect(result.markdownCv).not.toContain("Ställningsutbildning >9m");
    expect(result.markdownCv).not.toContain("Säkra Lyft");
    expect(result.verificationNotices.length).toBeGreaterThan(0);

    // Suggested Sweden config must pass schema validation and contain zero software dev residue
    const configValidation = validateUserSearchConfig(result.suggestedSearchConfig);
    expect(configValidation.valid).toBe(true);
    expect(result.suggestedSearchConfig.territory.countries).toEqual(["SE"]);
    expect(result.suggestedSearchConfig.territory.cities).toEqual(["Linköping", "Norrköping"]);
    expect(result.suggestedSearchConfig.careerProfile.qualifications).toEqual(["B-körkort"]);
    expect(result.suggestedSearchConfig.careerProfile.skills).toContain("ScaffCalc");
    expect(result.suggestedSearchConfig.careerProfile.skills).toContain("SolidWorks");

    const primarySp = result.suggestedSearchConfig.searchProfiles[0];
    expect(primarySp.targetOccupations).toContain("Ställningsbyggare");
    expect(primarySp.targetOccupations).toContain("Ställningsplanerare");
    expect(primarySp.prefer).not.toContain("React");
    expect(primarySp.prefer).not.toContain("TypeScript");
  });

  it("pivots a Brain Surgeon profile to Car Mechanic with zero software/engineering residue", async () => {
    const surgeonCvText = `
      Senior Consultant Neurosurgeon (Brain Surgeon) with 12 years of surgical practice.
      Skills: Microsurgical Diagnostics, Precision Instrument Maintenance, Safety Protocols, Team Coordination.
    `;

    const result = await generateCvPivot({
      candidateName: "Dr. Alex Lindqvist",
      sourceCvText: surgeonCvText,
      currentHeadline: "Brain Surgeon",
      currentSkills: ["Microsurgical Diagnostics", "Precision Instrument Maintenance"],
      targetRole: "Bilmekaniker",
      targetOccupations: ["Bilmekaniker", "Fordonstekniker"],
      targetFocus: "Felsökning, bromssystem, motorservice och diagnosverktyg",
      userDeclaredTools: ["OBD-II Scanner", "Bosch ESI[tronic]"],
      userDeclaredQualifications: [],
      territory: {
        cities: ["Malmö"],
        remotePolicy: "NO_REMOTE",
      },
      language: "sv",
      useAiRefinement: false,
    });

    expect(result.declaredQualifications).toEqual([]);
    expect(result.verificationNotices[0]).toContain("Inga certifikat eller behörigheter");
    expect(result.markdownCv).toContain("OBD-II Scanner");
    expect(result.markdownCv).not.toMatch(/React|TypeScript|Fullstack|Systems Engineering/i);

    const validation = validateUserSearchConfig(result.suggestedSearchConfig);
    expect(validation.valid).toBe(true);
    expect(result.suggestedSearchConfig.searchProfiles[0].targetOccupations).toEqual([
      "Bilmekaniker",
      "Fordonstekniker",
    ]);
    expect(result.suggestedSearchConfig.territory.countries).toEqual(["SE"]);
  });
});
