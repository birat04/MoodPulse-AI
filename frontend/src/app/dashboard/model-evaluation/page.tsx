"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FlaskConical,
  GitCompare,
  Info,
  Loader2,
  Play,
  Search,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import { API_BASE, apiFetch, ApiError } from "@/lib/api";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { SentimentBadge } from "@/components/ui/sentiment-badge";
import { useToast } from "@/components/ui/toast";

interface EvalCaseResult {
  id: string;
  text: string;
  expected: string;
  predicted: string;
  confidence: number;
  probabilities: { positive: number; negative: number; neutral: number };
  aspects?: { aspect: string; label: string; score: number; clause: string }[];
  expected_aspects?: { aspect: string; sentiment: string }[];
  model_name: string;
  model_version: string;
  category: string;
  difficulty: string;
  description: string;
  passed: boolean | null;
  status: "passed" | "failed" | "unsupported";
  execution_time_ms: number;
  explanation?: string;
  error?: string | null;
}

interface EvalMetrics {
  total_cases: number;
  in_scope_cases: number;
  passed: number;
  failed: number;
  unsupported: number;
  pass_rate: number;
  accuracy: number;
  precision_macro: number;
  recall_macro: number;
  f1_macro: number;
  f1_weighted: number;
  avg_inference_time_ms: number;
}

interface EvalRunData {
  id: number;
  model_key: string;
  model_name: string;
  model_version: string;
  dataset_version: string;
  dataset_filter: string;
  metrics: EvalMetrics;
  confusion_matrix: { labels: string[]; matrix: number[][] };
  category_breakdown: {
    category: string;
    total: number;
    passed: number;
    failed: number;
    unsupported: number;
    pass_rate: number;
  }[];
  results: EvalCaseResult[];
  created_at: string;
}

interface CompareModelEntry {
  model_key: string;
  model_name: string;
  model_version: string;
  metrics: EvalMetrics;
}

interface CustomTestItem {
  id?: number;
  text: string;
  model_key: string;
  model_name: string;
  model_version: string;
  expected_label: string | null;
  predicted_label: string;
  passed: boolean | null;
  confidence: number;
  probabilities: { positive: number; negative: number; neutral: number };
  inference_time_ms: number;
  explanation?: string;
}

function titleLabel(s: string): string {
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

export default function ModelEvaluationPage() {
  const { toast } = useToast();

  const [modelKey, setModelKey] = useState<"hybrid" | "vader" | "transformer">("hybrid");
  const [datasetFilter, setDatasetFilter] = useState<"all" | "core" | "hard">("all");
  const [runData, setRunData] = useState<EvalRunData | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");

  // Filters
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [expectedFilter, setExpectedFilter] = useState("");
  const [predictedFilter, setPredictedFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selectedCase, setSelectedCase] = useState<EvalCaseResult | null>(null);

  // Model comparison
  const [comparing, setComparing] = useState(false);
  const [comparison, setComparison] = useState<{
    transformer_available: boolean;
    unavailable_reason: string | null;
    models: CompareModelEntry[];
  } | null>(null);

  // Custom testing
  const [customText, setCustomText] = useState("");
  const [customModel, setCustomModel] = useState<"all" | "vader" | "transformer" | "hybrid">("all");
  const [customExpected, setCustomExpected] = useState("");
  const [customLoading, setCustomLoading] = useState(false);
  const [customResults, setCustomResults] = useState<CustomTestItem[]>([]);
  const [customHistory, setCustomHistory] = useState<CustomTestItem[]>([]);

  const loadLatest = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [res, hist] = await Promise.all([
        apiFetch<{ run: EvalRunData | null }>("/evaluation/results"),
        apiFetch<{ items: CustomTestItem[] }>("/evaluation/custom-test"),
      ]);
      setRunData(res.run);
      setCustomHistory(hist.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load evaluation data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLatest();
  }, [loadLatest]);

  const handleRunEvaluation = async () => {
    setRunning(true);
    setError("");
    try {
      const res = await apiFetch<EvalRunData>("/evaluation/run", {
        method: "POST",
        body: JSON.stringify({ model_key: modelKey, dataset_filter: datasetFilter }),
      });
      setRunData(res);
      toast(`Evaluation complete: ${res.metrics.passed}/${res.metrics.in_scope_cases} passed`, "success");
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Evaluation failed.";
      setError(msg);
      toast(msg, "error");
    } finally {
      setRunning(false);
    }
  };

  const handleCompareModels = async () => {
    setComparing(true);
    try {
      const res = await apiFetch<{
        transformer_available: boolean;
        unavailable_reason: string | null;
        models: CompareModelEntry[];
      }>(`/evaluation/compare?dataset_filter=${datasetFilter}`);
      setComparison(res);
      toast("Model comparison updated", "success");
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Comparison failed", "error");
    } finally {
      setComparing(false);
    }
  };

  const handleCustomTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customText.trim()) return;
    setCustomLoading(true);
    try {
      const res = await apiFetch<{ items: CustomTestItem[] }>("/evaluation/custom-test", {
        method: "POST",
        body: JSON.stringify({
          text: customText.trim(),
          model_selection: customModel,
          expected_label: customExpected || null,
        }),
      });
      setCustomResults(res.items);
      setCustomHistory((prev) => [...res.items, ...prev].slice(0, 20));
      toast("Custom text tested", "success");
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Custom test failed", "error");
    } finally {
      setCustomLoading(false);
    }
  };

  const categories = useMemo(() => {
    if (!runData) return [];
    return Array.from(new Set(runData.results.map((r) => r.category))).sort();
  }, [runData]);

  const filteredCases = useMemo(() => {
    if (!runData) return [];
    return runData.results.filter((r) => {
      if (statusFilter && r.status !== statusFilter) return false;
      if (categoryFilter && r.category !== categoryFilter) return false;
      if (expectedFilter && r.expected !== expectedFilter) return false;
      if (predictedFilter && r.predicted !== predictedFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!r.text.toLowerCase().includes(q) && !r.id.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [runData, statusFilter, categoryFilter, expectedFilter, predictedFilter, search]);

  return (
    <div className="space-y-6">
      {/* Top Section */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <FlaskConical className="h-6 w-6 text-indigo-600" />
            Model Evaluation
          </h1>
          <p className="text-sm text-slate-600">
            Benchmark your sentiment model against curated NLP test scenarios.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Model selector"
            value={modelKey}
            onChange={(e) => setModelKey(e.target.value as "hybrid" | "vader" | "transformer")}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
          >
            <option value="hybrid">Hybrid (Transformer/VADER + Mixed)</option>
            <option value="vader">VADER Baseline</option>
            <option value="transformer">DistilBERT Transformer</option>
          </select>

          <select
            aria-label="Dataset selector"
            value={datasetFilter}
            onChange={(e) => setDatasetFilter(e.target.value as "all" | "core" | "hard")}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
          >
            <option value="all">Full Suite (66 cases)</option>
            <option value="core">Core Categories</option>
            <option value="hard">Hard Scenarios Only</option>
          </select>

          <button
            onClick={handleRunEvaluation}
            disabled={running}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 text-white px-4 py-2 text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            Run Evaluation
          </button>

          {runData && (
            <div className="inline-flex rounded-lg border border-slate-300 bg-white overflow-hidden">
              <a
                href={`${API_BASE}/evaluation/export?format=csv&run_id=${runData.id}`}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 border-r border-slate-200"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </a>
              <a
                href={`${API_BASE}/evaluation/export?format=json&run_id=${runData.id}`}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 border-r border-slate-200"
              >
                JSON
              </a>
              <a
                href={`${API_BASE}/evaluation/export?format=summary_json&run_id=${runData.id}`}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Summary JSON
              </a>
            </div>
          )}

          <a
            href="#custom-testing"
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Test Custom Text
          </a>
        </div>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : !runData ? (
        <Card>
          <CardContent className="py-12 text-center">
            <FlaskConical className="h-10 w-10 text-indigo-600 mx-auto mb-3" />
            <h2 className="text-lg font-semibold text-slate-900 mb-1">
              No evaluation runs yet
            </h2>
            <p className="text-sm text-slate-600 mb-5 max-w-md mx-auto">
              Click <strong>Run Evaluation</strong> to execute the sentiment model against our
              curated 66-case NLP benchmark covering negation, sarcasm, mixed sentiment, slang, and more.
            </p>
            <button
              onClick={handleRunEvaluation}
              disabled={running}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 text-white px-5 py-2.5 text-sm font-semibold hover:bg-indigo-700"
            >
              {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              Run Evaluation Now
            </button>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Metric Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            <Card>
              <CardContent className="p-4">
                <div className="text-xs font-medium text-slate-500">Total Cases</div>
                <div className="text-2xl font-bold text-slate-900 mt-1">
                  {runData.metrics.total_cases}
                </div>
                {runData.metrics.unsupported > 0 && (
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {runData.metrics.unsupported} out-of-scope
                  </div>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs font-medium text-emerald-600">Passed</div>
                <div className="text-2xl font-bold text-emerald-700 mt-1">
                  {runData.metrics.passed}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs font-medium text-rose-600">Failed</div>
                <div className="text-2xl font-bold text-rose-700 mt-1">
                  {runData.metrics.failed}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs font-medium text-slate-500">Pass Rate</div>
                <div className="text-2xl font-bold text-indigo-600 mt-1">
                  {runData.metrics.pass_rate}%
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs font-medium text-slate-500">Macro F1</div>
                <div className="text-2xl font-bold text-slate-900 mt-1">
                  {runData.metrics.f1_macro.toFixed(3)}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Weighted: {runData.metrics.f1_weighted.toFixed(3)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs font-medium text-slate-500">Avg. Inference</div>
                <div className="text-2xl font-bold text-slate-900 mt-1">
                  {runData.metrics.avg_inference_time_ms} <span className="text-xs font-normal">ms</span>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs text-indigo-900 flex items-start gap-2.5">
            <Info className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
            <div>
              <strong>Pass Rate vs. Real-World Accuracy:</strong> The pass rate above ({runData.metrics.pass_rate}%,
              Precision {runData.metrics.precision_macro.toFixed(3)}, Recall {runData.metrics.recall_macro.toFixed(3)})
              measures performance on curated edge-case scenarios—not accuracy on an independent real-world dataset.
              Model: <code>{runData.model_name}</code> ({runData.model_version}).
            </div>
          </div>

          {/* Category Performance + Confusion Matrix */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <h2 className="font-semibold text-slate-900">Category Pass Rate (%)</h2>
              </CardHeader>
              <CardContent className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={runData.category_breakdown}
                    layout="vertical"
                    margin={{ left: 20 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <YAxis dataKey="category" type="category" width={110} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="pass_rate" name="Pass Rate (%)" fill="#4f46e5" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <h2 className="font-semibold text-slate-900">Confusion Matrix (Actual vs Predicted)</h2>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="min-w-full text-xs border-collapse">
                    <thead>
                      <tr>
                        <th className="p-2 text-left text-slate-500 border-b border-slate-200">
                          Actual \ Pred
                        </th>
                        {runData.confusion_matrix.labels.map((lbl) => (
                          <th key={lbl} className="p-2 text-center font-semibold text-slate-700 border-b border-slate-200">
                            {titleLabel(lbl)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {runData.confusion_matrix.labels.map((actualLbl, rIdx) => (
                        <tr key={actualLbl}>
                          <td className="p-2 font-semibold text-slate-700 border-b border-slate-100">
                            {titleLabel(actualLbl)}
                          </td>
                          {runData.confusion_matrix.matrix[rIdx].map((count, cIdx) => {
                            const isDiag = rIdx === cIdx;
                            return (
                              <td
                                key={cIdx}
                                className={`p-3 text-center font-bold border border-slate-100 ${
                                  isDiag && count > 0
                                    ? "bg-emerald-100 text-emerald-900"
                                    : !isDiag && count > 0
                                    ? "bg-rose-50 text-rose-800"
                                    : "bg-slate-50 text-slate-400"
                                }`}
                              >
                                {count}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Model Comparison */}
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="font-semibold text-slate-900 flex items-center gap-2">
                  <GitCompare className="h-4 w-4 text-indigo-600" />
                  Model Comparison (VADER vs Transformer vs Hybrid)
                </h2>
              </div>
              <button
                onClick={handleCompareModels}
                disabled={comparing}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                {comparing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Run Comparison
              </button>
            </CardHeader>
            <CardContent>
              {!comparison ? (
                <p className="text-sm text-slate-500">
                  Click <strong>Run Comparison</strong> to benchmark VADER, DistilBERT Transformer, and Hybrid side-by-side.
                </p>
              ) : (
                <div className="space-y-4">
                  {!comparison.transformer_available && comparison.unavailable_reason && (
                    <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-800">
                      {comparison.unavailable_reason}
                    </div>
                  )}
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={comparison.models.map((m) => ({
                          name: m.model_key.toUpperCase(),
                          accuracy: Math.round(m.metrics.accuracy * 100),
                          macro_f1: Math.round(m.metrics.f1_macro * 100),
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="name" />
                        <YAxis domain={[0, 100]} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="accuracy" name="Accuracy (%)" fill="#4f46e5" />
                        <Bar dataKey="macro_f1" name="Macro F1 (%)" fill="#10b981" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Test Case Table */}
          <Card>
            <CardHeader className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <h2 className="font-semibold text-slate-900">
                Test Cases ({filteredCases.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="h-4 w-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search ID or text..."
                    className="rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="">All Status</option>
                  <option value="passed">Passed</option>
                  <option value="failed">Failed</option>
                  <option value="unsupported">Unsupported</option>
                </select>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="">All Categories</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <select
                  value={expectedFilter}
                  onChange={(e) => setExpectedFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="">Expected: All</option>
                  <option value="positive">Positive</option>
                  <option value="negative">Negative</option>
                  <option value="neutral">Neutral</option>
                  <option value="mixed">Mixed</option>
                </select>
                <select
                  value={predictedFilter}
                  onChange={(e) => setPredictedFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="">Predicted: All</option>
                  <option value="positive">Positive</option>
                  <option value="negative">Negative</option>
                  <option value="neutral">Neutral</option>
                  <option value="mixed">Mixed</option>
                </select>
              </div>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">ID</th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Input Text</th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Category</th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Expected</th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Predicted</th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Confidence</th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Status</th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredCases.map((tc) => (
                    <tr
                      key={tc.id}
                      onClick={() => setSelectedCase(tc)}
                      className="hover:bg-indigo-50/40 cursor-pointer"
                    >
                      <td className="px-4 py-3 font-mono font-semibold text-slate-700">{tc.id}</td>
                      <td className="px-4 py-3 text-slate-800 max-w-sm truncate">{tc.text}</td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{tc.category}</td>
                      <td className="px-4 py-3"><SentimentBadge label={titleLabel(tc.expected)} /></td>
                      <td className="px-4 py-3"><SentimentBadge label={titleLabel(tc.predicted)} /></td>
                      <td className="px-4 py-3 text-slate-600">{(tc.confidence * 100).toFixed(0)}%</td>
                      <td className="px-4 py-3">
                        {tc.status === "passed" ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Passed
                          </span>
                        ) : tc.status === "failed" ? (
                          <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                            <XCircle className="h-3.5 w-3.5" /> Failed
                          </span>
                        ) : (
                          <span className="text-slate-500 font-medium">Unsupported</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{tc.execution_time_ms} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {/* Custom Text Testing */}
      <Card id="custom-testing">
        <CardHeader>
          <h2 className="font-semibold text-slate-900">Custom Text Testing</h2>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleCustomTest} className="space-y-3">
            <textarea
              rows={3}
              value={customText}
              onChange={(e) => setCustomText(e.target.value)}
              placeholder="Enter any custom sentence, sarcasm, emoji, or product review..."
              className="w-full rounded-lg border border-slate-300 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={customModel}
                onChange={(e) => setCustomModel(e.target.value as "all" | "vader" | "transformer" | "hybrid")}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="all">All Available Models</option>
                <option value="vader">VADER</option>
                <option value="transformer">Transformer</option>
                <option value="hybrid">Hybrid</option>
              </select>
              <select
                value={customExpected}
                onChange={(e) => setCustomExpected(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">Expected Sentiment (Optional)</option>
                <option value="positive">Positive</option>
                <option value="negative">Negative</option>
                <option value="neutral">Neutral</option>
                <option value="mixed">Mixed</option>
              </select>
              <button
                type="submit"
                disabled={customLoading || !customText.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 text-white px-4 py-2 text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60"
              >
                {customLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                Run Custom Test
              </button>
            </div>
          </form>

          {customResults.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              {customResults.map((res, idx) => (
                <div key={idx} className="rounded-xl border border-slate-200 p-4 bg-slate-50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-xs text-slate-900">{res.model_name}</span>
                    {res.passed === true && (
                      <span className="text-xs font-bold text-emerald-700">PASS</span>
                    )}
                    {res.passed === false && (
                      <span className="text-xs font-bold text-rose-700">FAIL</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <SentimentBadge label={titleLabel(res.predicted_label)} />
                    <span className="text-xs text-slate-500">
                      {(res.confidence * 100).toFixed(1)}% · {res.inference_time_ms} ms
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Pos: {(res.probabilities.positive * 100).toFixed(0)}% · Neg:{" "}
                    {(res.probabilities.negative * 100).toFixed(0)}% · Neu:{" "}
                    {(res.probabilities.neutral * 100).toFixed(0)}%
                  </div>
                  <div className="text-[11px] text-slate-400">Version: {res.model_version}</div>
                </div>
              ))}
            </div>
          )}

          {customHistory.length > 0 && (
            <div className="pt-2">
              <h3 className="text-xs font-semibold text-slate-500 mb-2">Recent Custom Tests</h3>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {customHistory.slice(0, 6).map((h, i) => (
                  <div key={i} className="flex items-center justify-between text-xs border border-slate-100 rounded-lg px-3 py-2 bg-white">
                    <span className="truncate max-w-md text-slate-700">{h.text}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-slate-400">{h.model_key}</span>
                      <SentimentBadge label={titleLabel(h.predicted_label)} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Model Limitations */}
      <Card>
        <CardHeader>
          <h2 className="font-semibold text-slate-900 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            Model Limitations &amp; Responsible Interpretation
          </h2>
        </CardHeader>
        <CardContent>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-sm text-slate-600 list-disc list-inside">
            <li>Sarcasm and irony are difficult to detect without broader conversational context.</li>
            <li>Missing context (e.g., short replies like &ldquo;Fine.&rdquo;) makes sentiment inherently ambiguous.</li>
            <li>Sentiment expression varies across cultures, regions, and domains.</li>
            <li>Slang and informal idioms evolve faster than static lexicons or older training corpora.</li>
            <li>Multilingual or code-mixed text requires dedicated multilingual models (marked out-of-scope here).</li>
            <li>Mixed sentiment can be distorted when compressed into a single overall label.</li>
            <li>Model confidence is a probability/magnitude score, not a guarantee of correctness.</li>
            <li>Predefined test cases benchmark edge cases and are not a substitute for an independently labeled real-world dataset.</li>
            <li>Evaluation metrics always depend on both the chosen model and the dataset distribution.</li>
          </ul>
        </CardContent>
      </Card>

      {/* Test Case Detail Modal */}
      {selectedCase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4">
          <div className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-sm text-slate-900">{selectedCase.id}</span>
                <span className="text-xs rounded bg-slate-100 px-2 py-0.5 text-slate-600">
                  {selectedCase.category} · {selectedCase.difficulty}
                </span>
              </div>
              <button
                onClick={() => setSelectedCase(null)}
                className="text-slate-400 hover:text-slate-600"
                aria-label="Close detail"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5 text-sm text-slate-900">
              {selectedCase.text}
            </div>

            {selectedCase.status === "failed" && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
                <strong>Mismatch Detected:</strong> Expected{" "}
                <strong>{titleLabel(selectedCase.expected)}</strong>, but model predicted{" "}
                <strong>{titleLabel(selectedCase.predicted)}</strong>.
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div><div className="text-slate-500 mb-1">Expected</div><SentimentBadge label={titleLabel(selectedCase.expected)} /></div>
              <div><div className="text-slate-500 mb-1">Predicted</div><SentimentBadge label={titleLabel(selectedCase.predicted)} /></div>
              <div><div className="text-slate-500 mb-1">Confidence</div><strong>{(selectedCase.confidence * 100).toFixed(1)}%</strong></div>
              <div><div className="text-slate-500 mb-1">Time</div><strong>{selectedCase.execution_time_ms} ms</strong></div>
            </div>

            <div className="text-xs space-y-1">
              <div className="font-semibold text-slate-700">Probabilities</div>
              <div className="text-slate-600">
                Positive: {(selectedCase.probabilities.positive * 100).toFixed(1)}% · Negative:{" "}
                {(selectedCase.probabilities.negative * 100).toFixed(1)}% · Neutral:{" "}
                {(selectedCase.probabilities.neutral * 100).toFixed(1)}%
              </div>
            </div>

            <div className="text-xs space-y-1">
              <div className="font-semibold text-slate-700">Why this test matters</div>
              <p className="text-slate-600">{selectedCase.description}</p>
              {selectedCase.explanation && (
                <p className="text-slate-500">Model note: {selectedCase.explanation}</p>
              )}
            </div>

            {selectedCase.aspects && selectedCase.aspects.length > 0 && (
              <div className="text-xs space-y-1.5">
                <div className="font-semibold text-slate-700">Extracted Aspects</div>
                <div className="flex flex-wrap gap-2">
                  {selectedCase.aspects.map((a, i) => (
                    <span key={i} className="rounded border border-slate-200 px-2 py-1 bg-slate-50">
                      {a.aspect} → <strong>{a.label}</strong>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
