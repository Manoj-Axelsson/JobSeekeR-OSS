"use client";

import { useState } from "react";
import { createBlankUserConfigTemplate } from "@/lib/schemas/userConfig";

interface ConfigImportExportPanelProps {
  onImported: () => Promise<void> | void;
  isDark: boolean;
}

export function ConfigImportExportPanel({ onImported, isDark }: ConfigImportExportPanelProps) {
  const [configFile, setConfigFile] = useState<File | null>(null);
  const [replaceProfile, setReplaceProfile] = useState(true);
  const [clearUnappliedFeed, setClearUnappliedFeed] = useState(true);
  const [triggerScan, setTriggerScan] = useState(true);
  const [importing, setImporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
    details?: string[];
  } | null>(null);

  const handleExportCurrentConfig = async () => {
    setStatusMessage(null);
    try {
      const res = await fetch("/api/profile/config");
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to export configuration");
      }
      const text = await res.text();
      const blob = new Blob([text], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `jobseeker-config-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to export configuration",
      });
    }
  };

  const handleDownloadBlankTemplate = () => {
    const template = createBlankUserConfigTemplate();
    const blob = new Blob([JSON.stringify(template, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "jobseeker-config.template.v1.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configFile) return;

    setImporting(true);
    setStatusMessage(null);

    try {
      const formData = new FormData();
      formData.append("file", configFile);
      formData.append("pivotMode", replaceProfile ? "REPLACE" : "ADD_TRACK");
      formData.append("clearUnappliedFeed", String(clearUnappliedFeed));
      formData.append("triggerScan", String(triggerScan));

      const res = await fetch("/api/profile/config/import", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setStatusMessage({
          type: "error",
          text: data.error || "Failed to import configuration",
          details: Array.isArray(data.details) ? data.details : undefined,
        });
        return;
      }

      const summary = data.pivotSummary;
      const scan = data.scanResult;
      const summaryParts = [
        `Configuration applied (${summary?.pivotMode || "REPLACE"}).`,
        summary?.clearedNewJobsCount
          ? `Cleared ${summary.clearedNewJobsCount} stale unapplied feed items (Saved & Applied preserved).`
          : null,
        scan
          ? `Sweden scan complete: ${scan.totalFound} found, ${scan.totalMatched} matched (${scan.newAdded} new).`
          : null,
      ].filter(Boolean);

      setStatusMessage({
        type: "success",
        text: summaryParts.join(" "),
      });
      setConfigFile(null);
      await onImported();
    } catch (err: unknown) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to import configuration",
      });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className={`rounded-2xl p-6 border space-y-4 ${
        isDark ? "bg-slate-900/80 border-slate-800" : "bg-white border-slate-200 shadow-sm"
      }`}
    >
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h3 className={`text-lg font-black ${isDark ? "text-amber-300" : "text-slate-900"}`}>
            📁 Portable Configuration File (.json) — Sweden Phase 1
          </h3>
          <p className={`text-xs mt-1 ${isDark ? "text-slate-400" : "text-slate-600"}`}>
            Load or export your personal skills, user-entered qualifications, search tracks, and
            Swedish territory. Each user account keeps its own isolated configuration.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCurrentConfig}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-200 text-xs font-bold border border-amber-500/30 cursor-pointer"
          >
            ⬇ Export My Config
          </button>
          <button
            type="button"
            onClick={handleDownloadBlankTemplate}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 cursor-pointer"
          >
            📄 Blank Template
          </button>
        </div>
      </div>

      <form onSubmit={handleImportConfig} className="space-y-3">
        <div>
          <label
            className={`block text-xs font-bold uppercase tracking-wider mb-1 ${
              isDark ? "text-slate-300" : "text-slate-700"
            }`}
          >
            Upload Configuration JSON (`jobseeker-config.v1.json`)
          </label>
          <input
            type="file"
            accept=".json,application/json"
            onChange={(e) => setConfigFile(e.target.files?.[0] || null)}
            className="w-full text-xs text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-amber-400 file:text-amber-950 hover:file:bg-amber-300 cursor-pointer"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={replaceProfile}
              onChange={(e) => setReplaceProfile(e.target.checked)}
              className="accent-amber-500"
            />
            <span className={isDark ? "text-slate-300" : "text-slate-800"}>
              Replace current profile &amp; tracks
            </span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={clearUnappliedFeed}
              onChange={(e) => setClearUnappliedFeed(e.target.checked)}
              className="accent-amber-500"
            />
            <span className={isDark ? "text-slate-300" : "text-slate-800"}>
              Clear unapplied NEW jobs
            </span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={triggerScan}
              onChange={(e) => setTriggerScan(e.target.checked)}
              className="accent-amber-500"
            />
            <span className={isDark ? "text-slate-300" : "text-slate-800"}>
              Run fresh Sweden search now
            </span>
          </label>
        </div>

        <button
          type="submit"
          disabled={!configFile || importing}
          className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-amber-950 font-black text-xs uppercase tracking-wider cursor-pointer shadow-md"
        >
          {importing ? "Applying Configuration & Scanning..." : "Upload Config & Apply"}
        </button>
      </form>

      {statusMessage && (
        <div
          className={`p-3 rounded-xl text-xs ${
            statusMessage.type === "success"
              ? "bg-emerald-950/70 border border-emerald-500/40 text-emerald-200"
              : "bg-red-950/70 border border-red-500/40 text-red-200"
          }`}
        >
          <p className="font-bold">{statusMessage.text}</p>
          {statusMessage.details && statusMessage.details.length > 0 && (
            <ul className="list-disc pl-5 mt-1 space-y-0.5">
              {statusMessage.details.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
