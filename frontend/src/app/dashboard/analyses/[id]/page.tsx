"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  Bar,
  BarChart,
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
import { Download, Lightbulb, Search } from "lucide-react";
import { API_BASE, apiFetch, ApiError } from "@/lib/api";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { SentimentBadge, StatusBadge } from "@/components/ui/sentiment-badge";
import { formatDate, formatNumber } from "@/lib/utils";

interface DetailResponse {
  analysis: {
    id: number;
    title: string;
    status: string;
    is_demo: boolean;
    total_posts: number;
    created_at: string;
  };
  metrics: {
    total: number;
    positive_count: number;
    negative_count: number;
    neutral_count: number;
    mixed_count: number;
    positive_pct: number;
    negative_pct: number;
    neutral_pct: number;
    mixed_pct: number;
    overall_score: number;
  };
  has_dates: boolean;
  trends: { date: string; score: number }[];
  keywords: {
    keyword: string;
    total_count: number;
    positive_count: number;
    negative_count: number;
    neutral_count: number;
  }[];
  insights: {
    executive_summary: string;
    top_praised_aspects: string[];
    top_complaints: string[];
    trending_topics: string[];
  };
}

interface PostRow {
  id: number;
  text: string;
  brand?: string | null;
  source?: string | null;
  published_at?: string | null;
  label: string;
  confidence: number;
  model_name: string;
}

const DIST_COLORS: Record<string, string> = {
  Positive: "#10b981",
  Negative: "#ef4444",
  Neutral: "#64748b",
  Mixed: "#f59e0b",
};

export default function AnalysisDetailPage() {
  const params = useParams<{ id: string }>();
  const analysisId = params.id;

  const [detail, setDetail] = useState<DetailResponse | null>(null);
  const [posts, setPosts] = useState<PostRow[]>([]);
  const [totalPosts, setTotalPosts] = useState(0);
  const [page, setPage] = useState(1);
  const [sentimentFilter, setSentimentFilter] = useState("");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("created_at");
  const [sortDir, setSortDir] = useState("desc");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const d = await apiFetch<DetailResponse>(`/analyses/${analysisId}`);
      setDetail(d);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load analysis.");
    } finally {
      setLoading(false);
    }
  }, [analysisId]);

  const loadPosts = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        page: String(page),
        page_size: "15",
        sort_by: sortBy,
        sort_dir: sortDir,
      });
      if (sentimentFilter) qs.set("sentiment", sentimentFilter);
      if (search.trim()) qs.set("search", search.trim());

      const res = await apiFetch<{ total: number; items: PostRow[] }>(
        `/analyses/${analysisId}/posts?${qs.toString()}`
      );
      setPosts(res.items);
      setTotalPosts(res.total);
    } catch {
      // ignore transient
    }
  }, [analysisId, page, sentimentFilter, search, sortBy, sortDir]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadPosts();
    }, 150);
    return () => clearTimeout(t);
  }, [loadPosts]);

  if (loading) {
    return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  if (error || !detail) {
    return (
      <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800">
        {error || "Analysis not found."}
      </div>
    );
  }

  const m = detail.metrics;
  const distData = [
    { name: "Positive", value: m.positive_count },
    { name: "Negative", value: m.negative_count },
    { name: "Neutral", value: m.neutral_count },
    { name: "Mixed", value: m.mixed_count },
  ].filter((d) => d.value > 0);

  const totalPages = Math.max(1, Math.ceil(totalPosts / 15));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold text-slate-900">{detail.analysis.title}</h1>
            <StatusBadge status={detail.analysis.status} />
            {detail.analysis.is_demo && (
              <span className="rounded bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700 border border-indigo-200">
                Demo data
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Created {formatDate(detail.analysis.created_at)} · {formatNumber(m.total)} posts
          </p>
        </div>

        <a
          href={`${API_BASE}/analyses/${analysisId}/export`}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 text-white px-4 py-2 text-sm font-semibold hover:bg-indigo-700"
        >
          <Download className="h-4 w-4" />
          Export CSV
        </a>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Card><CardContent className="p-5"><div className="text-xs text-slate-500">Score</div><div className="text-2xl font-bold text-indigo-600 mt-1">{m.overall_score}</div></CardContent></Card>
        <Card><CardContent className="p-5"><div className="text-xs text-emerald-600">Positive</div><div className="text-2xl font-bold text-emerald-700 mt-1">{m.positive_pct}%</div></CardContent></Card>
        <Card><CardContent className="p-5"><div className="text-xs text-rose-600">Negative</div><div className="text-2xl font-bold text-rose-700 mt-1">{m.negative_pct}%</div></CardContent></Card>
        <Card><CardContent className="p-5"><div className="text-xs text-slate-500">Neutral</div><div className="text-2xl font-bold text-slate-700 mt-1">{m.neutral_pct}%</div></CardContent></Card>
        <Card><CardContent className="p-5"><div className="text-xs text-amber-600">Mixed</div><div className="text-2xl font-bold text-amber-700 mt-1">{m.mixed_pct}%</div></CardContent></Card>
      </div>

      {/* Insights */}
      <Card>
        <CardHeader>
          <h2 className="font-semibold text-slate-900 flex items-center gap-2">
            <Lightbulb className="h-4 w-4 text-amber-500" />
            Automated Insights
          </h2>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
            {detail.insights.executive_summary}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <h3 className="font-semibold text-emerald-700 mb-2">Top Praised Aspects</h3>
              <ul className="space-y-1 text-slate-600 list-disc list-inside">
                {detail.insights.top_praised_aspects.length > 0
                  ? detail.insights.top_praised_aspects.map((x, i) => <li key={i}>{x}</li>)
                  : <li>No positive aspects detected</li>}
              </ul>
            </div>
            <div>
              <h3 className="font-semibold text-rose-700 mb-2">Top Complaints</h3>
              <ul className="space-y-1 text-slate-600 list-disc list-inside">
                {detail.insights.top_complaints.length > 0
                  ? detail.insights.top_complaints.map((x, i) => <li key={i}>{x}</li>)
                  : <li>No negative aspects detected</li>}
              </ul>
            </div>
            <div>
              <h3 className="font-semibold text-indigo-700 mb-2">Trending Topics</h3>
              <ul className="space-y-1 text-slate-600 list-disc list-inside">
                {detail.insights.trending_topics.length > 0
                  ? detail.insights.trending_topics.map((x, i) => <li key={i}>{x}</li>)
                  : <li>No keywords extracted</li>}
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900">Distribution</h2></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={distData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={50} outerRadius={80} label>
                  {distData.map((d) => (
                    <Cell key={d.name} fill={DIST_COLORS[d.name]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900">Trend Over Time</h2></CardHeader>
          <CardContent className="h-64">
            {detail.has_dates && detail.trends.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={detail.trends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="score" stroke="#4f46e5" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                No date column present in this dataset.
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Keywords Chart */}
      {detail.keywords.length > 0 && (
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900">Top Keywords by Sentiment</h2></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={detail.keywords.slice(0, 10)}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="keyword" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="positive_count" name="Positive" stackId="a" fill="#10b981" />
                <Bar dataKey="negative_count" name="Negative" stackId="a" fill="#ef4444" />
                <Bar dataKey="neutral_count" name="Neutral" stackId="a" fill="#64748b" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Posts Table */}
      <Card>
        <CardHeader className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <h2 className="font-semibold text-slate-900">Analyzed Posts ({formatNumber(totalPosts)})</h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="Search posts..."
                className="rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
            <select
              value={sentimentFilter}
              onChange={(e) => { setSentimentFilter(e.target.value); setPage(1); }}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            >
              <option value="">All Sentiments</option>
              <option value="Positive">Positive</option>
              <option value="Negative">Negative</option>
              <option value="Neutral">Neutral</option>
              <option value="Mixed">Mixed</option>
            </select>
            <select
              value={`${sortBy}:${sortDir}`}
              onChange={(e) => {
                const [col, dir] = e.target.value.split(":");
                setSortBy(col);
                setSortDir(dir);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            >
              <option value="created_at:desc">Newest first</option>
              <option value="confidence:desc">Highest confidence</option>
              <option value="confidence:asc">Lowest confidence</option>
              <option value="label:asc">Label A-Z</option>
            </select>
          </div>
        </CardHeader>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Text</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Brand</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Source</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Sentiment</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Confidence</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {posts.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 text-slate-800 max-w-md">{p.text}</td>
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{p.brand || "—"}</td>
                  <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{p.source || "—"}</td>
                  <td className="px-4 py-3 whitespace-nowrap"><SentimentBadge label={p.label} /></td>
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{(p.confidence * 100).toFixed(0)}%</td>
                  <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{formatDate(p.published_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between px-6 py-3 border-t border-slate-100 text-xs text-slate-600">
          <span>Page {page} of {totalPages}</span>
          <div className="flex gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="rounded border border-slate-300 px-3 py-1 disabled:opacity-40"
            >
              Prev
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded border border-slate-300 px-3 py-1 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </Card>
    </div>
  );
}
