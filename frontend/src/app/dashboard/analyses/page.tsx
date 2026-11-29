"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Database, ExternalLink, Loader2, Search, Trash2 } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/sentiment-badge";
import { useToast } from "@/components/ui/toast";
import { formatDate, formatNumber } from "@/lib/utils";

interface AnalysisItem {
  id: number;
  title: string;
  status: string;
  is_demo: boolean;
  total_posts: number;
  processed_posts: number;
  overall_score: number;
  positive_pct: number;
  negative_pct: number;
  created_at: string;
}

export default function AnalysesListPage() {
  const { toast } = useToast();
  const [items, setItems] = useState<AnalysisItem[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<AnalysisItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadAnalyses = useCallback(async (q = "") => {
    setLoading(true);
    setError("");
    try {
      const qs = q.trim() ? `?search=${encodeURIComponent(q.trim())}` : "";
      const res = await apiFetch<{ items: AnalysisItem[] }>(`/analyses${qs}`);
      setItems(res.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load analyses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadAnalyses(search);
    }, 200);
    return () => clearTimeout(timer);
  }, [search, loadAnalyses]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/analyses/${deleteTarget.id}`, { method: "DELETE" });
      toast("Analysis deleted", "success");
      setDeleteTarget(null);
      await loadAnalyses(search);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Delete failed", "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Analyses</h1>
          <p className="text-sm text-slate-600">
            Browse, search, open, or delete your saved sentiment analyses.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search analyses..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-20 rounded-xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Database className="h-8 w-8 text-slate-400 mx-auto mb-3" />
            <h2 className="font-semibold text-slate-900 mb-1">No analyses found</h2>
            <p className="text-sm text-slate-500 mb-4">
              Import a CSV dataset or load demo data from the dashboard.
            </p>
            <Link
              href="/dashboard/import"
              className="inline-flex items-center rounded-lg bg-indigo-600 text-white px-4 py-2 text-sm font-semibold hover:bg-indigo-700"
            >
              Import CSV
            </Link>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-6 py-3 text-left font-semibold text-slate-600">Title</th>
                  <th className="px-6 py-3 text-left font-semibold text-slate-600">Status</th>
                  <th className="px-6 py-3 text-left font-semibold text-slate-600">Posts</th>
                  <th className="px-6 py-3 text-left font-semibold text-slate-600">Score</th>
                  <th className="px-6 py-3 text-left font-semibold text-slate-600">Created</th>
                  <th className="px-6 py-3 text-right font-semibold text-slate-600">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {items.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="px-6 py-4 font-medium text-slate-900">
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/dashboard/analyses/${a.id}`}
                          className="hover:text-indigo-600 hover:underline"
                        >
                          {a.title}
                        </Link>
                        {a.is_demo && (
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 border border-indigo-200">
                            Demo data
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <StatusBadge status={a.status} />
                    </td>
                    <td className="px-6 py-4 text-slate-600">{formatNumber(a.total_posts)}</td>
                    <td className="px-6 py-4 font-semibold text-indigo-600">{a.overall_score}</td>
                    <td className="px-6 py-4 text-slate-500">{formatDate(a.created_at)}</td>
                    <td className="px-6 py-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Link
                          href={`/dashboard/analyses/${a.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Open
                        </Link>
                        <button
                          onClick={() => setDeleteTarget(a)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900 mb-2">Delete Analysis?</h3>
            <p className="text-sm text-slate-600 mb-6">
              Are you sure you want to delete <strong>{deleteTarget.title}</strong>? All
              associated posts, sentiment results, and keywords will be permanently removed.
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="inline-flex items-center gap-2 rounded-lg bg-rose-600 text-white px-4 py-2 text-sm font-semibold hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
