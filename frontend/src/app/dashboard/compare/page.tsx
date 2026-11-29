"use client";

import React, { useCallback, useEffect, useState } from "react";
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
import { GitCompare } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

interface BrandRow {
  brand: string;
  mentions: number;
  overall_score: number;
  positive_pct: number;
  negative_pct: number;
  neutral_pct: number;
  mixed_pct: number;
  top_keywords: { keyword: string; total_count: number }[];
}

export default function CompareBrandsPage() {
  const [availableBrands, setAvailableBrands] = useState<string[]>([]);
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [comparison, setComparison] = useState<BrandRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchComparison = useCallback(async (brands?: string[]) => {
    setLoading(true);
    setError("");
    try {
      const qs =
        brands && brands.length >= 2
          ? `?brands=${encodeURIComponent(brands.join(","))}`
          : "";
      const res = await apiFetch<{
        available_brands: string[];
        selected_brands: string[];
        comparison: BrandRow[];
      }>(`/comparison${qs}`);
      setAvailableBrands(res.available_brands);
      setSelectedBrands(res.selected_brands);
      setComparison(res.comparison);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load brand comparison.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchComparison();
  }, [fetchComparison]);

  const toggleBrand = (brand: string) => {
    const next = selectedBrands.includes(brand)
      ? selectedBrands.filter((b) => b !== brand)
      : [...selectedBrands, brand];
    setSelectedBrands(next);
    if (next.length >= 2) {
      fetchComparison(next);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Brand Comparison</h1>
        <p className="text-sm text-slate-600">
          Compare 2 or more brands from your uploaded or demo datasets.
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : availableBrands.length < 2 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <GitCompare className="h-8 w-8 text-slate-400 mx-auto mb-3" />
            <h2 className="font-semibold text-slate-900 mb-1">Not enough brands to compare</h2>
            <p className="text-sm text-slate-500">
              Upload a CSV with a Brand column containing at least 2 brands, or load the Demo
              dataset from the dashboard.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader>
              <h2 className="font-semibold text-slate-900">Select Brands (2+ required)</h2>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {availableBrands.map((b) => {
                const active = selectedBrands.includes(b);
                return (
                  <button
                    key={b}
                    onClick={() => toggleBrand(b)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold border transition-colors ${
                      active
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    {b}
                  </button>
                );
              })}
            </CardContent>
          </Card>

          {selectedBrands.length < 2 ? (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-800">
              Select at least 2 brands to view the comparison chart.
            </div>
          ) : (
            <>
              <Card>
                <CardHeader>
                  <h2 className="font-semibold text-slate-900">Sentiment Split & Overall Score</h2>
                </CardHeader>
                <CardContent className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={comparison}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="brand" tick={{ fontSize: 12 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="overall_score" name="Score (0-100)" fill="#4f46e5" />
                      <Bar dataKey="positive_pct" name="Positive %" fill="#10b981" />
                      <Bar dataKey="negative_pct" name="Negative %" fill="#ef4444" />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {comparison.map((row) => (
                  <Card key={row.brand}>
                    <CardHeader className="flex items-center justify-between">
                      <h3 className="font-bold text-slate-900">{row.brand}</h3>
                      <span className="text-sm font-bold text-indigo-600">
                        {row.overall_score} / 100
                      </span>
                    </CardHeader>
                    <CardContent className="space-y-3 text-sm">
                      <div className="flex justify-between text-slate-600">
                        <span>Mentions</span>
                        <strong>{row.mentions}</strong>
                      </div>
                      <div className="flex justify-between text-emerald-700">
                        <span>Positive / Negative</span>
                        <strong>
                          {row.positive_pct}% / {row.negative_pct}%
                        </strong>
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-slate-500 mb-1.5">
                          Top Keywords
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {row.top_keywords.map((k) => (
                            <span
                              key={k.keyword}
                              className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700"
                            >
                              {k.keyword} ({k.total_count})
                            </span>
                          ))}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
