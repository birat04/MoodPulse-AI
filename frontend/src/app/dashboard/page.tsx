"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart,
  Bar,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Database,
  FileSpreadsheet,
  Loader2,
  MessageSquareText,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/sentiment-badge";
import { useToast } from "@/components/ui/toast";
import { formatDate, formatNumber } from "@/lib/utils";

interface OverviewData {
  total_analyses: number;
  metrics: {
    total: number;
    positive_pct: number;
    negative_pct: number;
    neutral_pct: number;
    mixed_pct: number;
    overall_score: number;
  };
  has_dates: boolean;
  distribution: { name: string; value: number; pct: number }[];
  recent_analyses: {
    id: number;
    title: string;
    status: string;
    is_demo: boolean;
    total_posts: number;
    overall_score: number;
    created_at: string;
  }[];
}

interface TrendsData {
  has_dates: boolean;
  points: {
    date: string;
    positive: number;
    negative: number;
    neutral: number;
    mixed: number;
    score: number;
  }[];
}

interface KeywordItem {
  keyword: string;
  total_count: number;
  positive_count: number;
  negative_count: number;
  neutral_count: number;
  mixed_count: number;
}

const DIST_COLORS: Record<string, string> = {
  Positive: "#10b981",
  Negative: "#ef4444",
  Neutral: "#64748b",
  Mixed: "#f59e0b",
};

export default function DashboardOverviewPage() {
  const { toast } = useToast();
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [trends, setTrends] = useState<TrendsData | null>(null);
  const [keywords, setKeywords] = useState<KeywordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [seedingDemo, setSeedingDemo] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [ov, tr, kw] = await Promise.all([
        apiFetch<OverviewData>("/dashboard/overview"),
        apiFetch<TrendsData>("/dashboard/trends"),
        apiFetch<{ items: KeywordItem[] }>("/dashboard/keywords?limit=10"),
      ]);
      setOverview(ov);
      setTrends(tr);
      setKeywords(kw.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleLoadDemo = async () => {
    setSeedingDemo(true);
    try {
      await apiFetch("/analyses/demo", { method: "POST" });
      toast("Loaded Demo data (320 posts)!", "success");
      await loadData();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Failed to load demo data", "error");
    } finally {
      setSeedingDemo(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-48 bg-slate-200 rounded animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <Card className="border-rose-200 bg-rose-50">
        <CardContent className="text-rose-800 text-sm flex items-center justify-between">
          <span>{error}</span>
          <button
            onClick={loadData}
            className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
          >
            Retry
          </button>
        </CardContent>
      </Card>
    );
  }

  if (!overview || overview.metrics.total === 0) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Dashboard Overview</h1>
            <p className="text-sm text-slate-600">Understand the voice of your audience</p>
          </div>
        </div>

        <Card>
          <CardContent className="py-14 text-center max-w-lg mx-auto">
            <div className="h-12 w-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-4">
              <Sparkles className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-semibold text-slate-900 mb-2">
              No analyzed data yet
            </h2>
            <p className="text-sm text-slate-600 mb-6">
              Get started by analyzing a single text, importing a CSV dataset, or loading our
              built-in 320-post Demo dataset.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                onClick={handleLoadDemo}
                disabled={seedingDemo}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 text-white px-4 py-2.5 text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60"
              >
                {seedingDemo ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Database className="h-4 w-4" />
                )}
                Load demo data (Demo data)
              </button>
              <Link
                href="/dashboard/import"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <FileSpreadsheet className="h-4 w-4" />
                Import CSV
              </Link>
              <Link
                href="/dashboard/analyze"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <MessageSquareText className="h-4 w-4" />
                Analyze Text
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const m = overview.metrics;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard Overview</h1>
          <p className="text-sm text-slate-600">
            Aggregated metrics across {overview.total_analyses} analyses
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleLoadDemo}
            disabled={seedingDemo}
            className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 px-3.5 py-2 text-sm font-semibold hover:bg-indigo-100 disabled:opacity-60"
          >
            {seedingDemo ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Database className="h-4 w-4" />
            )}
            Load demo data
          </button>
          <Link
            href="/dashboard/import"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 text-white px-3.5 py-2 text-sm font-semibold hover:bg-indigo-700"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Import CSV
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Card>
          <CardContent className="p-5">
            <div className="text-xs font-medium text-slate-500">Total Posts</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {formatNumber(m.total)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <div className="text-xs font-medium text-slate-500">Overall Score</div>
            <div className="text-2xl font-bold text-indigo-600 mt-1">
              {m.overall_score} <span className="text-xs font-normal text-slate-400">/ 100</span>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <div className="text-xs font-medium text-emerald-600">Positive</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1">{m.positive_pct}%</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <div className="text-xs font-medium text-rose-600">Negative</div>
            <div className="text-2xl font-bold text-rose-700 mt-1">{m.negative_pct}%</div>
          </CardContent>
        </Card>
        <Card className="col-span-2 lg:col-span-1">
          <CardContent className="p-5">
            <div className="text-xs font-medium text-slate-500">Neutral / Mixed</div>
            <div className="text-2xl font-bold text-slate-700 mt-1">
              {m.neutral_pct}% <span className="text-sm text-amber-600">/ {m.mixed_pct}%</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <h2 className="font-semibold text-slate-900">Sentiment Distribution</h2>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={overview.distribution.filter((d) => d.value > 0)}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={90}
                  paddingAngle={3}
                  label={({ name, pct }) => `${name} (${pct}%)`}
                >
                  {overview.distribution
                    .filter((d) => d.value > 0)
                    .map((entry) => (
                      <Cell key={entry.name} fill={DIST_COLORS[entry.name] || "#64748b"} />
                    ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="font-semibold text-slate-900 flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-indigo-600" />
              Sentiment Trend Over Time
            </h2>
          </CardHeader>
          <CardContent className="h-72">
            {trends && trends.has_dates && trends.points.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trends.points}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="score"
                    name="Score (0-100)"
                    stroke="#4f46e5"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-center text-sm text-slate-500 px-6">
                No date column was mapped in your datasets. Upload a CSV with a date column
                to view sentiment trends over time.
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Top Keywords & Recent Analyses */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <h2 className="font-semibold text-slate-900">Top TF-IDF Keywords</h2>
          </CardHeader>
          <CardContent className="h-72">
            {keywords.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={keywords.slice(0, 8)} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="keyword" type="category" width={110} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="positive_count" name="Positive" stackId="a" fill="#10b981" />
                  <Bar dataKey="negative_count" name="Negative" stackId="a" fill="#ef4444" />
                  <Bar dataKey="neutral_count" name="Neutral" stackId="a" fill="#64748b" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                No keywords extracted yet.
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Recent Analyses</h2>
            <Link
              href="/dashboard/analyses"
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              View all
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-slate-100">
              {overview.recent_analyses.map((a) => (
                <Link
                  key={a.id}
                  href={`/dashboard/analyses/${a.id}`}
                  className="flex items-center justify-between px-6 py-3.5 hover:bg-slate-50 transition-colors"
                >
                  <div className="min-w-0 pr-4">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm text-slate-900 truncate">
                        {a.title}
                      </span>
                      {a.is_demo && (
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 border border-indigo-200">
                          Demo data
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {formatNumber(a.total_posts)} posts · {formatDate(a.created_at)}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-sm font-semibold text-indigo-600">
                      {a.overall_score}
                    </span>
                    <StatusBadge status={a.status} />
                  </div>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
