"use client";

import { useState } from "react";
import type { CvPivotResult } from "@/intelligence/pivot/cvPivotEngine";

interface CvPivotConverterProps {
  onPivotApplied: () => Promise<void> | void;
  isDark: boolean;
}

function splitCommaList(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

export function CvPivotConverter({ onPivotApplied, isDark }: CvPivotConverterProps) {
  const [targetRole, setTargetRole] = useState("");
  const [targetOccupationsText, setTargetOccupationsText] = useState("");
  const [targetFocus, setTargetFocus] = useState("");
  const [toolsText, setToolsText] = useState("");
  const [qualificationsText, setQualificationsText] = useState("");
  const [citiesText, setCitiesText] = useState("");
  const [regionsText, setRegionsText] = useState("");
  const [remotePolicy, setRemotePolicy] = useState<"ALLOWED" | "NO_REMOTE" | "REQUIRED">("ALLOWED");
  const [language, setLanguage] = useState<"en" | "sv">("sv");
  const [sourceCvText, setSourceCvText] = useState("");

  const [generating, setGenerating] = useState(false);
  const [applying, setApplying] = useState(false);
  const [pivotResult, setPivotResult] = useState<CvPivotResult | null>(null);
  const [editableMarkdown, setEditableMarkdown] = useState("");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const runPivotRequest = async (opts: { saveAsDocument: boolean; applyAndSearch: boolean }) => {
    if (!targetRole.trim()) {
      setFeedback({ type: "error", text: "Please enter a target role first." });
      return;
    }

    if (opts.applyAndSearch || opts.saveAsDocument) {
      setApplying(true);
    } else {
      setGenerating(true);
    }
    setFeedback(null);

    try {
      const res = await fetch("/api/profile/pivot-cv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetRole: targetRole.trim(),
          targetOccupations: splitCommaList(targetOccupationsText),
          targetFocus: targetFocus.trim(),
          userDeclaredTools: splitCommaList(toolsText),
          userDeclaredQualifications: splitCommaList(qualificationsText),
          sourceCvText: sourceCvText.trim() || undefined,
          territory: {
            cities: splitCommaList(citiesText),
            regions: splitCommaList(regionsText),
            remotePolicy,
          },
          language,
          useAiRefinement: true,
          saveAsDocument: opts.saveAsDocument,
          applyAndSearch: opts.applyAndSearch,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to generate CV pivot");
      }

      setPivotResult(data.pivot);
      setEditableMarkdown(data.pivot.markdownCv);

      if (opts.applyAndSearch) {
        const scan = data.scanResult;
        setFeedback({
          type: "success",
          text: scan
            ? `Pivot activated! Cleared stale unapplied items and searched Sweden: ${scan.totalFound} found, ${scan.totalMatched} matched (${scan.newAdded} new).`
            : "Pivot CV saved and active Sweden search profile updated.",
        });
        await onPivotApplied();
      } else if (opts.saveAsDocument) {
        setFeedback({
          type: "success",
          text: `Saved reframed CV (${data.savedDocument?.filename || "pivot-cv.md"}) to your account.`,
        });
        await onPivotApplied();
      }
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to run CV pivot",
      });
    } finally {
      setGenerating(false);
      setApplying(false);
    }
  };

  const handleDownloadMarkdown = () => {
    if (!editableMarkdown) return;
    const blob = new Blob([editableMarkdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const slug = (targetRole || "pivot-cv").toLowerCase().replace(/[^a-z0-9]+/g, "-");
    a.download = `${slug}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const inputClass = isDark
    ? "w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
    : "w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-amber-500";

  const labelClass = `block text-xs font-bold uppercase tracking-wider mb-1 ${
    isDark ? "text-slate-300" : "text-slate-700"
  }`;

  return (
    <div
      className={`rounded-2xl p-6 border space-y-5 ${
        isDark ? "bg-slate-900/80 border-slate-800" : "bg-white border-slate-200 shadow-sm"
      }`}
    >
      <div>
        <h3 className={`text-lg font-black ${isDark ? "text-amber-300" : "text-slate-900"}`}>
          🔄 Evidence-Based CV Pivot &amp; Career Transition Converter
        </h3>
        <p className={`text-xs mt-1 ${isDark ? "text-slate-400" : "text-slate-600"}`}>
          Reframe your existing CV background toward any new target role in Sweden using your own
          calculation/planning tools and user-entered qualifications—strictly without inventing
          credentials.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className={labelClass}>Target Role *</label>
          <input
            type="text"
            value={targetRole}
            onChange={(e) => setTargetRole(e.target.value)}
            placeholder="e.g. Scaffolder / Ställningsbyggare, Car Mechanic"
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass}>Additional Swedish Search Titles (comma-separated)</label>
          <input
            type="text"
            value={targetOccupationsText}
            onChange={(e) => setTargetOccupationsText(e.target.value)}
            placeholder="e.g. Ställningsmontör, Ställningsplanerare"
            className={inputClass}
          />
        </div>

        <div className="md:col-span-2">
          <label className={labelClass}>Target Role Focus &amp; Core Responsibilities</label>
          <input
            type="text"
            value={targetFocus}
            onChange={(e) => setTargetFocus(e.target.value)}
            placeholder="e.g. Load calculations, erection planning, and accounting for scaffolding plans"
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass}>Tools &amp; Software You Use (comma-separated)</label>
          <input
            type="text"
            value={toolsText}
            onChange={(e) => setToolsText(e.target.value)}
            placeholder="e.g. ScaffCalc, SolidWorks"
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass}>
            Your Qualifications &amp; Licenses (user-entered only)
          </label>
          <input
            type="text"
            value={qualificationsText}
            onChange={(e) => setQualificationsText(e.target.value)}
            placeholder="Enter only certificates, licenses, or diplomas you actually hold"
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass}>Sweden Cities / Municipalities (comma-separated)</label>
          <input
            type="text"
            value={citiesText}
            onChange={(e) => setCitiesText(e.target.value)}
            placeholder="e.g. Linköping, Norrköping (blank = all Sweden)"
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass}>Sweden Regions &amp; Output Language</label>
          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              value={regionsText}
              onChange={(e) => setRegionsText(e.target.value)}
              placeholder="e.g. Östergötland"
              className={`${inputClass} col-span-2`}
            />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value === "en" ? "en" : "sv")}
              className={inputClass}
            >
              <option value="sv">Svenska</option>
              <option value="en">English</option>
            </select>
          </div>
        </div>

        <div className="md:col-span-2">
          <label className={labelClass}>
            Source CV Text (Optional — leave blank to use your latest uploaded CV)
          </label>
          <textarea
            rows={3}
            value={sourceCvText}
            onChange={(e) => setSourceCvText(e.target.value)}
            placeholder="Paste CV text here to reframe directly, or leave blank to pull from your uploaded CV document..."
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass}>Remote Policy (Sweden Phase 1)</label>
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
            <option value="ALLOWED">Allowed (On-site / Hybrid / Remote)</option>
            <option value="NO_REMOTE">On-site Required (No Remote)</option>
            <option value="REQUIRED">Remote Only</option>
          </select>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={generating || applying}
          onClick={() => runPivotRequest({ saveAsDocument: false, applyAndSearch: false })}
          className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs uppercase tracking-wider cursor-pointer shadow-sm"
        >
          {generating ? "Generating Preview..." : "Generate Pivot CV Preview"}
        </button>

        <button
          type="button"
          disabled={generating || applying}
          onClick={() => runPivotRequest({ saveAsDocument: true, applyAndSearch: true })}
          className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-amber-950 font-black text-xs uppercase tracking-wider cursor-pointer shadow-md"
        >
          {applying ? "Activating & Scanning Sweden..." : "Activate Pivot & Run Fresh Search 🚀"}
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl text-xs font-bold ${
            feedback.type === "success"
              ? "bg-emerald-950/70 border border-emerald-500/40 text-emerald-200"
              : "bg-red-950/70 border border-red-500/40 text-red-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {pivotResult && (
        <div className="pt-4 border-t border-slate-700/60 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className={`text-sm font-black ${isDark ? "text-white" : "text-slate-900"}`}>
              Preview: {pivotResult.reframedHeadline}{" "}
              <span className="text-[11px] font-normal opacity-75">
                ({pivotResult.engineMode})
              </span>
            </h4>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 text-xs font-bold border border-slate-700 cursor-pointer"
              >
                ⬇ Download .md
              </button>
              <button
                type="button"
                disabled={applying}
                onClick={() => runPivotRequest({ saveAsDocument: true, applyAndSearch: false })}
                className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold cursor-pointer"
              >
                💾 Save to Account CVs
              </button>
            </div>
          </div>

          {pivotResult.verificationNotices.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs text-amber-200 space-y-1">
              <p className="font-black uppercase tracking-wider text-[11px] text-amber-300">
                Verification &amp; Non-Fabrication Notices
              </p>
              {pivotResult.verificationNotices.map((n, i) => (
                <p key={i}>• {n}</p>
              ))}
            </div>
          )}

          {pivotResult.transferableEvidence.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {pivotResult.transferableEvidence.map((item, idx) => (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border text-xs ${
                    isDark
                      ? "bg-slate-950/80 border-slate-800 text-slate-200"
                      : "bg-slate-50 border-slate-200 text-slate-800"
                  }`}
                >
                  <p className="font-bold text-amber-400">{item.category}</p>
                  <p className="mt-1">
                    <strong>Verified:</strong> {item.sourceEvidence}
                  </p>
                  <p className="mt-1 opacity-90">
                    <strong>Bridge:</strong> {item.targetApplication}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div>
            <label className={labelClass}>Editable Reframed CV (Markdown)</label>
            <textarea
              rows={10}
              value={editableMarkdown}
              onChange={(e) => setEditableMarkdown(e.target.value)}
              className={`${inputClass} font-mono text-xs`}
            />
          </div>
        </div>
      )}
    </div>
  );
}
