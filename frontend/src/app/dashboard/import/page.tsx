"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";

function parsePreviewCsv(text: string): { headers: string[]; rows: string[][] } {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };
  const splitLine = (line: string) => {
    const out: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = splitLine(lines[0]);
  const rows = lines.slice(1, 6).map(splitLine);
  return { headers, rows };
}

export default function ImportCsvPage() {
  const router = useRouter();
  const { toast } = useToast();

  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [previewRows, setPreviewRows] = useState<string[][]>([]);

  const [textCol, setTextCol] = useState("");
  const [dateCol, setDateCol] = useState("");
  const [sourceCol, setSourceCol] = useState("");
  const [brandCol, setBrandCol] = useState("");

  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [jobId, setJobId] = useState<number | null>(null);
  const [progress, setProgress] = useState<{
    status: string;
    processed_posts: number;
    total_posts: number;
    error_message?: string | null;
  } | null>(null);

  const handleFileSelect = async (selected: File | null) => {
    setError("");
    if (!selected) return;
    if (!selected.name.toLowerCase().endsWith(".csv")) {
      setError("Only .csv files are supported.");
      return;
    }
    if (selected.size > 5 * 1024 * 1024) {
      setError("File exceeds maximum size of 5 MB.");
      return;
    }
    setFile(selected);
    if (!title) {
      setTitle(selected.name.replace(/\.csv$/i, ""));
    }
    const text = await selected.slice(0, 64 * 1024).text();
    const { headers: h, rows } = parsePreviewCsv(text);
    setHeaders(h);
    setPreviewRows(rows);

    // Auto-detect common column names
    const lower = (s: string) => s.toLowerCase();
    setTextCol(h.find((c) => ["text", "review", "comment", "body", "feedback"].includes(lower(c))) || h[0] || "");
    setDateCol(h.find((c) => ["date", "published_at", "created_at", "timestamp"].includes(lower(c))) || "");
    setSourceCol(h.find((c) => ["source", "platform", "channel"].includes(lower(c))) || "");
    setBrandCol(h.find((c) => ["brand", "product", "company"].includes(lower(c))) || "");
  };

  useEffect(() => {
    if (!jobId) return;
    const interval = setInterval(async () => {
      try {
        const st = await apiFetch<{
          status: string;
          processed_posts: number;
          total_posts: number;
          error_message?: string | null;
        }>(`/uploads/${jobId}/status`);
        setProgress(st);
        if (st.status === "Completed") {
          clearInterval(interval);
          toast("CSV analysis completed!", "success");
          router.push(`/dashboard/analyses/${jobId}`);
        } else if (st.status === "Failed") {
          clearInterval(interval);
          setError(st.error_message || "CSV processing failed.");
          setUploading(false);
        }
      } catch {
        clearInterval(interval);
        setUploading(false);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [jobId, router, toast]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !textCol) {
      setError("Please select a CSV file and map the required text column.");
      return;
    }
    setError("");
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("title", title || file.name);
      form.append("text_column", textCol);
      if (dateCol) form.append("date_column", dateCol);
      if (sourceCol) form.append("source_column", sourceCol);
      if (brandCol) form.append("brand_column", brandCol);

      const res = await apiFetch<{
        analysis_id: number;
        status: string;
        total_posts: number;
        skipped_rows: number;
      }>("/uploads/csv", {
        method: "POST",
        body: form,
      });

      setJobId(res.analysis_id);
      setProgress({
        status: res.status,
        processed_posts: 0,
        total_posts: res.total_posts,
      });
      toast(`Processing ${res.total_posts} rows...`, "info");
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Upload failed.";
      setError(msg);
      toast(msg, "error");
      setUploading(false);
    }
  };

  const downloadTemplate = () => {
    const csv =
      "text,date,source,brand,author\n" +
      '"The camera is amazing, but the battery life is terrible.",2026-11-20,Twitter/X,PixelNova Pro,alex_m\n' +
      '"Fast delivery and great packaging!",2026-11-21,Trustpilot,ShopSphere,priya_k\n';
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "moodpulse_template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Import CSV</h1>
          <p className="text-sm text-slate-600">
            Upload customer feedback CSVs (max 5 MB), map columns, and run batch sentiment analysis.
          </p>
        </div>
        <button
          type="button"
          onClick={downloadTemplate}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Download className="h-4 w-4" />
          Download CSV Template
        </button>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <Card>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-6">
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFileSelect(e.dataTransfer.files?.[0] || null);
              }}
              className="border-2 border-dashed border-slate-300 rounded-xl p-8 text-center hover:border-indigo-400 transition-colors bg-slate-50"
            >
              <Upload className="h-8 w-8 text-indigo-600 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-900 mb-1">
                {file ? file.name : "Drag and drop your CSV file here"}
              </p>
              <p className="text-xs text-slate-500 mb-4">UTF-8 CSV up to 5 MB</p>
              <label className="inline-flex items-center gap-2 rounded-lg bg-white border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer hover:bg-slate-50">
                <FileSpreadsheet className="h-4 w-4" />
                Browse File
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            {headers.length > 0 && (
              <>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Analysis Title
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Text Column (Required) *
                    </label>
                    <select
                      value={textCol}
                      onChange={(e) => setTextCol(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      {headers.map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Date Column (Optional)
                    </label>
                    <select
                      value={dateCol}
                      onChange={(e) => setDateCol(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      <option value="">None</option>
                      {headers.map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Source Column (Optional)
                    </label>
                    <select
                      value={sourceCol}
                      onChange={(e) => setSourceCol(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      <option value="">None</option>
                      {headers.map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Brand Column (Optional)
                    </label>
                    <select
                      value={brandCol}
                      onChange={(e) => setBrandCol(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      <option value="">None</option>
                      {headers.map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Preview Table */}
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 mb-2">
                    CSV Preview (first {previewRows.length} rows)
                  </h3>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="min-w-full text-xs divide-y divide-slate-200">
                      <thead className="bg-slate-50">
                        <tr>
                          {headers.map((h) => (
                            <th key={h} className="px-3 py-2 text-left font-semibold text-slate-700">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {previewRows.map((row, idx) => (
                          <tr key={idx}>
                            {headers.map((_, cIdx) => (
                              <td key={cIdx} className="px-3 py-2 text-slate-600 max-w-xs truncate">
                                {row[cIdx] || ""}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {progress && (
                  <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-4">
                    <div className="flex items-center justify-between text-sm font-medium text-indigo-900 mb-2">
                      <span>Status: {progress.status}</span>
                      <span>
                        {progress.processed_posts} / {progress.total_posts} posts
                      </span>
                    </div>
                    <div className="w-full bg-indigo-200 rounded-full h-2">
                      <div
                        className="bg-indigo-600 h-2 rounded-full transition-all"
                        style={{
                          width: `${
                            progress.total_posts > 0
                              ? Math.round((progress.processed_posts / progress.total_posts) * 100)
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={uploading}
                    className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 text-white px-5 py-2.5 text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {uploading && <Loader2 className="h-4 w-4 animate-spin" />}
                    Start Batch Analysis
                  </button>
                </div>
              </>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
