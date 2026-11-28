"use client";

import { useEffect, useState } from "react";

interface UploadedDocumentSummary {
  id: string;
  filename: string;
  fileType: string;
  extractedSkills: string[];
  uploadedAt: string;
}

interface DocumentUploaderProps {
  onUploadSuccess?: () => void;
}

export function DocumentUploader({ onUploadSuccess }: DocumentUploaderProps) {
  const [file, setFile] = useState<File | null>(null);
  const [fileType, setFileType] = useState<"CV" | "CERTIFICATE" | "COVER_LETTER">("CV");
  const [uploadMode, setUploadMode] = useState<"append" | "replace">("append");
  const [customKeywords, setCustomKeywords] = useState("");
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [extractedSkills, setExtractedSkills] = useState<string[]>([]);
  const [documents, setDocuments] = useState<UploadedDocumentSummary[]>([]);

  const loadDocuments = async () => {
    try {
      const res = await fetch("/api/documents/upload");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setDocuments(data);
        }
      }
    } catch {
      // ignore initial load error if unauthenticated
    }
  };

  useEffect(() => {
    let cancelled = false;
    async function initDocuments() {
      try {
        const res = await fetch("/api/documents/upload");
        if (res.ok && !cancelled) {
          const data = await res.json();
          if (Array.isArray(data)) {
            setDocuments(data);
          }
        }
      } catch {
        // ignore initial load error if unauthenticated
      }
    }
    void initDocuments();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;

    setUploading(true);
    setMessage(null);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("fileType", fileType);
    formData.append("mode", uploadMode);
    if (customKeywords.trim()) {
      formData.append("knownKeywords", customKeywords.trim());
    }

    try {
      const res = await fetch("/api/documents/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Upload failed");
      }

      setMessage({ type: "success", text: `Successfully parsed ${data.document.filename}!` });
      setExtractedSkills(data.document.extractedSkills || []);
      setFile(null);
      await loadDocuments();

      if (onUploadSuccess) onUploadSuccess();
    } catch (err: unknown) {
      const errMessage = err instanceof Error ? err.message : "";
      setMessage({ type: "error", text: errMessage || "Failed to upload document" });
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteDocument = async (id: string) => {
    try {
      const res = await fetch(`/api/documents/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setDocuments((prev) => prev.filter((doc) => doc.id !== id));
        if (onUploadSuccess) onUploadSuccess();
      }
    } catch (err) {
      console.error("Failed to delete document:", err);
    }
  };

  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-xl backdrop-blur-md">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-9 h-9 rounded-lg bg-indigo-500/20 text-indigo-400 flex items-center justify-center font-bold text-lg">
          📄
        </div>
        <div>
          <h3 className="text-lg font-bold text-slate-100">Upload CV &amp; Certificates</h3>
          <p className="text-xs text-slate-400">
            Domain-agnostic PDF or Text parsing for any profession, software tools, and licenses
          </p>
        </div>
      </div>

      <form onSubmit={handleUpload} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="cursor-pointer">
            <span className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
              Document Type
            </span>
            <select
              value={fileType}
              onChange={(e) => {
                const value = e.target.value;

                if (value === "CV" || value === "CERTIFICATE" || value === "COVER_LETTER") {
                  setFileType(value);
                }
              }}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
            >
              <option value="CV">Curriculum Vitae (CV / Resume)</option>
              <option value="CERTIFICATE">Educational / Competence Certificate</option>
              <option value="COVER_LETTER">Cover Letter / Pitch</option>
            </select>
          </label>

          <label className="cursor-pointer">
            <span className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
              Profile Skill Update Mode
            </span>
            <select
              value={uploadMode}
              onChange={(e) => setUploadMode(e.target.value === "replace" ? "replace" : "append")}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
            >
              <option value="append">Append to existing skills</option>
              <option value="replace">Replace existing profile skills (Career Pivot)</option>
            </select>
          </label>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
            Additional Tools / Qualifications to Detect (Optional, comma-separated)
          </label>
          <input
            type="text"
            value={customKeywords}
            onChange={(e) => setCustomKeywords(e.target.value)}
            placeholder="e.g. ScaffCalc, SolidWorks, Ställningsutbildning, B-körkort"
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div>
          <span className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
            Choose File (.pdf, .txt, .docx)
          </span>
          <input
            type="file"
            accept=".pdf,.txt,.doc,.docx"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="w-full text-xs text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-indigo-600 file:text-white hover:file:bg-indigo-500 cursor-pointer"
          />
        </div>

        <button
          type="submit"
          disabled={!file || uploading}
          className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:opacity-90 disabled:opacity-50 transition-all shadow-lg shadow-indigo-600/20"
        >
          {uploading ? "Parsing Document..." : "Upload & Extract Competences"}
        </button>
      </form>

      {message && (
        <div
          className={`mt-4 p-3 rounded-xl text-xs font-medium ${
            message.type === "success"
              ? "bg-emerald-950/60 border border-emerald-500/30 text-emerald-300"
              : "bg-red-950/60 border border-red-500/30 text-red-300"
          }`}
        >
          {message.text}
        </div>
      )}

      {extractedSkills.length > 0 && (
        <div className="mt-4 pt-4 border-t border-slate-800">
          <span className="text-xs font-semibold text-slate-400 block mb-2">
            Extracted Competences ({extractedSkills.length}):
          </span>
          <div className="flex flex-wrap gap-1.5">
            {extractedSkills.map((skill, idx) => (
              <span
                key={idx}
                className="px-2.5 py-1 rounded-lg text-xs font-medium bg-indigo-950/80 border border-indigo-500/30 text-indigo-300"
              >
                {skill}
              </span>
            ))}
          </div>
        </div>
      )}

      {documents.length > 0 && (
        <div className="mt-4 pt-4 border-t border-slate-800 space-y-2">
          <span className="text-xs font-semibold text-slate-400 block">
            Account Documents ({documents.length}):
          </span>
          <div className="space-y-1.5">
            {documents.map((doc) => (
              <div
                key={doc.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-200 truncate">
                    {doc.filename}{" "}
                    <span className="text-[10px] text-indigo-300 ml-1">({doc.fileType})</span>
                  </p>
                  {doc.extractedSkills.length > 0 && (
                    <p className="text-[11px] text-slate-400 truncate">
                      {doc.extractedSkills.join(", ")}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteDocument(doc.id)}
                  className="px-2 py-1 rounded-lg bg-red-950/70 hover:bg-red-900 text-red-300 border border-red-500/30 text-[11px] font-bold shrink-0 cursor-pointer"
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
