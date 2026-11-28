import { describe, it, expect } from "vitest";
import { evaluateJobMatch } from "../matcher";

describe("JobseekeR™ Skill Matcher Service", () => {
  it("should evaluate a software developer job posting correctly when user skills are provided", () => {
    const title = "Senior Fullstack Developer (React, TypeScript, Next.js)";
    const description =
      "We are seeking an experienced developer with skills in React, TypeScript, Next.js, Node.js, and GraphQL.";

    const result = evaluateJobMatch(title, description, ["React", "TypeScript", "Next.js"]);

    expect(result.matchScore).toBeGreaterThanOrEqual(40);
    expect(result.matchedSkills.length).toBeGreaterThan(0);
  });

  it("should incorporate custom profile skills from uploaded CV documents", () => {
    const title = "Cloud Solutions Engineer";
    const description = "Role requires Kubernetes, Terraform, AWS, and Python expertise.";
    const customSkills = ["Kubernetes", "Terraform", "AWS", "Python"];

    const result = evaluateJobMatch(title, description, customSkills);

    expect(result.matchScore).toBeGreaterThan(50);
    expect(result.matchedSkills).toContain("Kubernetes");
    expect(result.matchedSkills).toContain("Terraform");
  });

  it("should inject zero hardcoded skills when profile skills and preferences are omitted and score arbitrary domains", () => {
    const emptyResult = evaluateJobMatch(
      "Ställningsbyggare",
      "Erfaren ställningsplanerare sökes för beräkningar i ScaffCalc och SolidWorks."
    );
    expect(emptyResult.matchedSkills).toEqual([]);

    const scaffolderResult = evaluateJobMatch(
      "Ställningsplanerare",
      "Beräkningar, arbetsberedning och ritningar i ScaffCalc och SolidWorks i Linköping.",
      ["ScaffCalc", "SolidWorks", "Load Calculations"],
      "Candidate",
      "Scaffolder Planner",
      "Nordic Scaffold AB",
      "Linköping",
      {
        mustHave: [],
        prefer: ["ScaffCalc", "SolidWorks", "Beräkningar"],
        niceToHave: [],
        exclude: [],
        explore: [],
        targetOccupations: ["Ställningsplanerare", "Ställningsbyggare"],
      },
      {
        countries: ["SE"],
        regions: ["Östergötland"],
        municipalities: ["Linköping"],
        cities: ["Linköping"],
        remotePolicy: "NO_REMOTE",
        discoveryPolicy: "SHOW_SEPARATELY",
      }
    );

    expect(scaffolderResult.eligibilityStatus).toBe("ELIGIBLE");
    expect(scaffolderResult.feedType).toBe("PRIMARY");
    expect(scaffolderResult.matchScore).toBeGreaterThanOrEqual(70);
    expect(scaffolderResult.matchedSkills).toContain("ScaffCalc");
    expect(scaffolderResult.matchedSkills).toContain("SolidWorks");
  });
});
