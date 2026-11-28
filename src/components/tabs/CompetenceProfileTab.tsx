"use client";

import { useState } from "react";
import { ConfigImportExportPanel } from "@/components/ConfigImportExportPanel";
import { CvPivotConverter } from "@/components/CvPivotConverter";

export interface CompetenceProfileTabProps {
  profileName: string;
  minScore: number;
  onMinScoreChange: (score: number) => void;
  excludedCompanies: string[];
  onToggleCompanyExclusion: (company: string) => Promise<void> | void;
  onOpenOnboarding: () => void;
  isDark: boolean;
  userProfile?: {
    headline?: string;
    languages?: string;
    targetRoles?: string[];
    skills?: Record<string, string[]> | string[];
    qualifications?: string[];
    territory?: {
      regions?: string[];
      municipalities?: string[];
      cities?: string[];
      remotePolicy?: "REQUIRED" | "ALLOWED" | "NO_REMOTE";
    } | null;
    v2?: {
      careerProfile?: {
        headline?: string;
        summary?: string;
        skills?: string[];
        qualifications?: string[];
      } | null;
      searchProfiles?: Array<{
        id: string;
        name: string;
        isPrimary: boolean;
        targetOccupations: string[];
        targetIndustries: string[];
        mustHave: string[];
        prefer: string[];
        niceToHave: string[];
        exclude: string[];
        minMatchScore: number;
      }>;
      territory?: {
        regions?: string[];
        municipalities?: string[];
        cities?: string[];
        remotePolicy?: "REQUIRED" | "ALLOWED" | "NO_REMOTE";
      } | null;
    };
  } | null;
  onProfileUpdated?: () => Promise<void> | void;
}

export function toggleExcludedCompany(excludedCompanies: string[], companyName: string): string[] {
  const trimmed = companyName.trim();
  if (!trimmed) return excludedCompanies;
  if (excludedCompanies.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
    return excludedCompanies.filter((c) => c.toLowerCase() !== trimmed.toLowerCase());
  }
  return [...excludedCompanies, trimmed];
}

function parseCommaList(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

function resolveProfileSkills(userProfile: CompetenceProfileTabProps["userProfile"]): string[] {
  const v2Skills = userProfile?.v2?.careerProfile?.skills;
  if (Array.isArray(v2Skills) && v2Skills.length > 0) return v2Skills;
  if (Array.isArray(userProfile?.skills)) return userProfile.skills;
  if (userProfile?.skills && typeof userProfile.skills === "object") {
    return Array.from(new Set(Object.values(userProfile.skills).flat().filter(Boolean)));
  }
  return [];
}

export function CompetenceProfileTab({
  profileName,
  minScore,
  onMinScoreChange,
  excludedCompanies,
  onToggleCompanyExclusion,
  onOpenOnboarding,
  isDark,
  userProfile,
  onProfileUpdated,
}: CompetenceProfileTabProps) {
  const primarySp =
    userProfile?.v2?.searchProfiles?.find((sp) => sp.isPrimary) ||
    userProfile?.v2?.searchProfiles?.[0];
  const initialTerritory = userProfile?.v2?.territory || userProfile?.territory;

  const [newCompanyToBlock, setNewCompanyToBlock] = useState("");
  const [headline, setHeadline] = useState(
    () => userProfile?.v2?.careerProfile?.headline || userProfile?.headline || ""
  );
  const [summary, setSummary] = useState(
    () => userProfile?.v2?.careerProfile?.summary || ""
  );
  const [languages, setLanguages] = useState(() => userProfile?.languages || "");
  const [skillsText, setSkillsText] = useState(() =>
    resolveProfileSkills(userProfile).join(", ")
  );
  const [qualificationsText, setQualificationsText] = useState(() =>
    (userProfile?.qualifications || userProfile?.v2?.careerProfile?.qualifications || []).join(
      ", "
    )
  );
  const [targetOccupationsText, setTargetOccupationsText] = useState(() =>
    (primarySp?.targetOccupations || userProfile?.targetRoles || []).join(", ")
  );
  const [preferText, setPreferText] = useState(() => (primarySp?.prefer || []).join(", "));
  const [mustHaveText, setMustHaveText] = useState(() => (primarySp?.mustHave || []).join(", "));
  const [excludeText, setExcludeText] = useState(() => (primarySp?.exclude || []).join(", "));
  const [citiesText, setCitiesText] = useState(() =>
    (initialTerritory?.cities || []).join(", ")
  );
  const [regionsText, setRegionsText] = useState(() =>
    (initialTerritory?.regions || []).join(", ")
  );
  const [remotePolicy, setRemotePolicy] = useState<"REQUIRED" | "ALLOWED" | "NO_REMOTE">(
    () => initialTerritory?.remotePolicy || "ALLOWED"
  );

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const handleSaveProfile = async (opts: { replaceAndSearch: boolean }) => {
    setSaving(true);
    setSaveMessage(null);
    const targetOccupations = parseCommaList(targetOccupationsText);
    const skills = parseCommaList(skillsText);
    const qualifications = parseCommaList(qualificationsText);
    const prefer = parseCommaList(preferText);
    const mustHave = parseCommaList(mustHaveText);
    const exclude = parseCommaList(excludeText);
    const cities = parseCommaList(citiesText);
    const regions = parseCommaList(regionsText);

    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          headline: headline.trim(),
          summary: summary.trim(),
          languages: languages.trim(),
          location: cities[0] || regions[0] || "Sweden",
          targetRoles: targetOccupations,
          skills,
          qualifications,
          prefer: prefer.length > 0 ? prefer : skills,
          mustHave,
          exclude,
          minMatchScore: minScore,
          territory: {
            countries: ["SE"],
            regions,
            municipalities: cities,
            cities,
            remotePolicy,
          },
          replaceProfile: opts.replaceAndSearch,
          resetFeed: opts.replaceAndSearch,
          triggerScan: opts.replaceAndSearch,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update profile");
      }

      const scan = data.scanResult;
      setSaveMessage({
        type: "success",
        text: opts.replaceAndSearch
          ? scan
            ? `Profile replaced! Cleared ${data.clearedNewJobsCount || 0} stale items and searched Sweden: ${scan.totalFound} found, ${scan.totalMatched} matched (${scan.newAdded} new).`
            : "Profile replaced and stale unapplied items cleared."
          : "Profile, qualifications, and search configuration saved.",
      });

      if (onProfileUpdated) {
        await onProfileUpdated();
      }
    } catch (err: unknown) {
      setSaveMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save profile",
      });
    } finally {
      setSaving(false);
    }
  };

  const inputClass = isDark
    ? "w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
    : "w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-amber-500";

  const labelClass = `block text-xs font-bold uppercase tracking-wider mb-1 ${
    isDark ? "text-slate-300" : "text-slate-700"
  }`;

  const activeSkills = parseCommaList(skillsText);
  const activeQualifications = parseCommaList(qualificationsText);

  return (
    <div className="space-y-6 max-w-5xl">
      <div
        className={`rounded-2xl p-6 border space-y-6 transition ${
          isDark ? "bg-slate-900/80 border-slate-800" : "bg-white border-slate-200 shadow-sm"
        }`}
      >
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2
              className={`text-xl sm:text-2xl font-black ${
                isDark ? "text-white" : "text-slate-900"
              }`}
            >
              {profileName || "Candidate Profile"} — Dynamic Profile, Qualifications &amp; Search
              Config
            </h2>
            <p
              className={`text-xs sm:text-sm mt-1 ${isDark ? "text-slate-400" : "text-slate-600"}`}
            >
              All skills, tools, user-entered qualifications, target roles, and Swedish regions are
              100% user-configured with zero hardcoded profession assumptions.
            </p>
          </div>
          <button
            onClick={onOpenOnboarding}
            className="px-4 py-2 bg-amber-400 hover:bg-amber-300 text-amber-950 font-black text-xs uppercase tracking-wider rounded-xl transition cursor-pointer shadow-md shrink-0"
          >
            🚀 Guided Setup Wizard
          </button>
        </div>

        {/* Dynamic Editable Profile, Qualifications & Search Configuration */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={labelClass}>Professional Headline</label>
            <input
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="e.g. Scaffolder Planner, Car Mechanic, Brain Surgeon"
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Languages (comma separated)</label>
            <input
              type="text"
              value={languages}
              onChange={(e) => setLanguages(e.target.value)}
              placeholder="e.g. Swedish, English"
              className={inputClass}
            />
          </div>

          <div className="md:col-span-2">
            <label className={labelClass}>Career Summary</label>
            <textarea
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Brief summary of your verified strengths and what roles you target..."
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>
              Skills, Software &amp; Tools (comma separated)
            </label>
            <input
              type="text"
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              placeholder="e.g. ScaffCalc, SolidWorks, Load Calculations, Erection Planning"
              className={inputClass}
            />
            {activeSkills.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {activeSkills.map((sk) => (
                  <span
                    key={sk}
                    className="px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-indigo-950/80 text-indigo-200 border border-indigo-500/30"
                  >
                    {sk}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className={labelClass}>
              Qualifications, Certificates &amp; Licenses (user-entered only)
            </label>
            <input
              type="text"
              value={qualificationsText}
              onChange={(e) => setQualificationsText(e.target.value)}
              placeholder="Enter only qualifications/licenses you hold (e.g. B-körkort)"
              className={inputClass}
            />
            {activeQualifications.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {activeQualifications.map((q) => (
                  <span
                    key={q}
                    className="px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-emerald-950/80 text-emerald-200 border border-emerald-500/30"
                  >
                    ✓ {q}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className={labelClass}>Target Occupations / Search Titles (comma separated)</label>
            <input
              type="text"
              value={targetOccupationsText}
              onChange={(e) => setTargetOccupationsText(e.target.value)}
              placeholder="e.g. Ställningsbyggare, Ställningsplanerare"
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Preferred Search Keywords (comma separated)</label>
            <input
              type="text"
              value={preferText}
              onChange={(e) => setPreferText(e.target.value)}
              placeholder="e.g. ScaffCalc, SolidWorks, Ritningsläsning, Planering"
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Must-Have Requirements (comma separated)</label>
            <input
              type="text"
              value={mustHaveText}
              onChange={(e) => setMustHaveText(e.target.value)}
              placeholder="Optional hard criteria required in job ads"
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Exclude Keywords (comma separated)</label>
            <input
              type="text"
              value={excludeText}
              onChange={(e) => setExcludeText(e.target.value)}
              placeholder="Terms that should automatically discard matching job ads"
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Sweden Cities / Municipalities (comma separated)</label>
            <input
              type="text"
              value={citiesText}
              onChange={(e) => setCitiesText(e.target.value)}
              placeholder="e.g. Linköping, Norrköping (leave empty for all Sweden)"
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Sweden Regions &amp; Remote Policy (Phase 1: SE)</label>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={regionsText}
                onChange={(e) => setRegionsText(e.target.value)}
                placeholder="e.g. Östergötland"
                className={`${inputClass} col-span-2`}
              />
              <select
                value={remotePolicy}
                onChange={(e) =>
                  setRemotePolicy(
                    e.target.value === "NO_REMOTE"
                      ? "NO_REMOTE"
                      : e.target.value === "REQUIRED"
                        ? "REQUIRED"
                        : "ALLOWED"
                  )
                }
                className={inputClass}
              >
                <option value="ALLOWED">Remote Allowed</option>
                <option value="NO_REMOTE">On-site Only</option>
                <option value="REQUIRED">Remote Only</option>
              </select>
            </div>
          </div>
        </div>

        {/* Scanner Threshold Slider */}
        <div
          className={`pt-4 border-t space-y-2 ${isDark ? "border-slate-800" : "border-slate-200"}`}
        >
          <label
            className={`text-[17px] font-semibold flex justify-between ${
              isDark ? "text-slate-300" : "text-slate-700"
            }`}
          >
            <span>Candidate Match Preference Benchmark:</span>
            <span className="text-emerald-600 font-bold text-[21px]">{minScore}% Benchmark</span>
          </label>
          <input
            type="range"
            min="20"
            max="85"
            value={minScore}
            onChange={(e) => onMinScoreChange(Number(e.target.value))}
            className="w-full accent-emerald-600 cursor-pointer"
          />
          <p className={`text-[14px] ${isDark ? "text-slate-500" : "text-slate-500"}`}>
            Jobs scoring {minScore}% or higher and passing your Must-Have / Exclude rules enter your
            feed.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSaveProfile({ replaceAndSearch: false })}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs uppercase tracking-wider cursor-pointer shadow-sm"
          >
            {saving ? "Saving..." : "💾 Save Profile & Criteria"}
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => handleSaveProfile({ replaceAndSearch: true })}
            className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-amber-950 font-black text-xs uppercase tracking-wider cursor-pointer shadow-md"
          >
            {saving
              ? "Replacing & Searching Sweden..."
              : "🔄 Replace Profile & Run Fresh Search (Clear Unapplied Feed)"}
          </button>
        </div>

        {saveMessage && (
          <div
            className={`p-3 rounded-xl text-xs font-bold ${
              saveMessage.type === "success"
                ? "bg-emerald-950/70 border border-emerald-500/40 text-emerald-200"
                : "bg-red-950/70 border border-red-500/40 text-red-200"
            }`}
          >
            {saveMessage.text}
          </div>
        )}

        {/* 🚫 Excluded Companies & Employer Blacklist Manager */}
        <div
          className={`pt-6 border-t space-y-4 ${isDark ? "border-slate-800" : "border-slate-200"}`}
        >
          <div>
            <h3 className="text-[20px] font-extrabold text-red-400 flex items-center space-x-2">
              <span>🚫 Excluded Companies &amp; Employer Blacklist</span>
            </h3>
            <p className={`text-[16px] mt-0.5 ${isDark ? "text-slate-400" : "text-slate-600"}`}>
              Job ads from these employers will be automatically hidden from your daily feed and API
              scans.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (newCompanyToBlock.trim()) {
                onToggleCompanyExclusion(newCompanyToBlock);
                setNewCompanyToBlock("");
              }
            }}
            className="flex flex-col sm:flex-row gap-3"
          >
            <input
              type="text"
              placeholder="Type company name to block (e.g. Acme Corp, Unwanted Company AB)..."
              value={newCompanyToBlock}
              onChange={(e) => setNewCompanyToBlock(e.target.value)}
              className="flex-1 bg-[#241203] border border-amber-500/40 rounded-xl px-4 py-2.5 text-sm text-amber-100 placeholder:opacity-50 focus:outline-none focus:ring-1 focus:ring-amber-400 transition"
            />
            <button
              type="submit"
              disabled={!newCompanyToBlock.trim()}
              className="px-5 py-2.5 bg-red-800 hover:bg-red-700 disabled:opacity-50 text-white font-bold text-sm rounded-xl transition cursor-pointer shadow-sm shrink-0"
            >
              + Block Company
            </button>
          </form>

          <div className="flex flex-wrap gap-2 pt-2">
            {excludedCompanies.length === 0 ? (
              <p className="text-xs text-amber-200/60 italic">No companies currently blocked.</p>
            ) : (
              excludedCompanies.map((comp) => (
                <span
                  key={comp}
                  className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-xl text-xs font-bold bg-red-950/90 text-red-200 border border-red-500/40 shadow-sm"
                >
                  <span>🏢 {comp}</span>
                  <button
                    type="button"
                    onClick={() => onToggleCompanyExclusion(comp)}
                    className="text-red-400 hover:text-white font-black text-sm ml-1 cursor-pointer"
                    title={`Remove ${comp} from blacklist`}
                  >
                    ✕
                  </button>
                </span>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Portable User Config Import / Export */}
      <ConfigImportExportPanel
        onImported={async () => {
          if (onProfileUpdated) await onProfileUpdated();
        }}
        isDark={isDark}
      />

      {/* Evidence-Based CV Pivot & Reframing Converter */}
      <CvPivotConverter
        onPivotApplied={async () => {
          if (onProfileUpdated) await onProfileUpdated();
        }}
        isDark={isDark}
      />
    </div>
  );
}
