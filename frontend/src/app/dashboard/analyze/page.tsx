"use client";

import React, { useState } from "react";
import { Loader2, Sparkles, Split } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { SentimentBadge } from "@/components/ui/sentiment-badge";
import { useToast } from "@/components/ui/toast";

interface AnalyzeResult {
  normalized_text: string;
  label: string;
  model_name: string;
  confidence: number;
  scores: Record<string, unknown>;
  aspects: { aspect: string; label: string; score: number; clause: string }[];
  keywords: { keyword: string; total_count: number; tfidf_score: number }[];
  vader: {
    model_name: string;
    label: string;
    scores: Record<string, number>;
    confidence: number;
  };
  transformer: {
    model_name: string;
    label: string;
    scores: Record<string, unknown>;
    confidence: number;
  };
}

const EXAMPLES = [
  "The camera is amazing, but the battery life is terrible.",
  "I don't like the new update at all, it keeps crashing.",
  "Fast delivery and super friendly support! Best purchase this year.",
  "The package arrived on Wednesday afternoon.",
];

export default function AnalyzeTextPage() {
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [useTransformer, setUseTransformer] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AnalyzeResult | null>(null);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) {
      setError("Please enter some text to analyze.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await apiFetch<AnalyzeResult>("/sentiment/analyze", {
        method: "POST",
        body: JSON.stringify({ text, use_transformer: useTransformer }),
      });
      setResult(data);
      toast("Text analyzed successfully", "success");
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Analysis failed.";
      setError(msg);
      toast(msg, "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Analyze Text</h1>
        <p className="text-sm text-slate-600">
          Test single-post sentiment with VADER, DistilBERT, Mixed-clause, and aspect detection.
        </p>
      </div>

      <Card>
        <CardContent>
          <form onSubmit={handleAnalyze} className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-sm font-medium text-slate-700">
                  Input Text
                </label>
                <span className="text-xs text-slate-500">{text.length} / 5000 chars</span>
              </div>
              <textarea
                rows={4}
                maxLength={5000}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Type or paste customer feedback, a review, or a comment..."
                className="w-full rounded-lg border border-slate-300 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Examples:</span>
              {EXAMPLES.map((ex, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setText(ex)}
                  className="text-xs rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-slate-700 hover:bg-slate-100"
                >
                  {ex.slice(0, 40)}...
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-2">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useTransformer}
                  onChange={(e) => setUseTransformer(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                Enable DistilBERT Transformer (auto-falls back to VADER if unavailable)
              </label>

              <button
                type="submit"
                disabled={loading || !text.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 text-white px-5 py-2.5 text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                Analyze Sentiment
              </button>
            </div>
          </form>

          {error && (
            <div className="mt-4 rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800">
              {error}
            </div>
          )}
        </CardContent>
      </Card>

      {result && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card>
              <CardContent className="p-5">
                <div className="text-xs font-medium text-slate-500 mb-2">Final Sentiment</div>
                <div className="flex items-center gap-3">
                  <SentimentBadge label={result.label} className="text-sm px-3 py-1" />
                  <span className="text-xs text-slate-500">Model: {result.model_name}</span>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <div className="text-xs font-medium text-slate-500 mb-1">
                  Model Confidence (not accuracy)
                </div>
                <div className="text-2xl font-bold text-slate-900">
                  {(result.confidence * 100).toFixed(1)}%
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <div className="text-xs font-medium text-slate-500 mb-1">Extracted Keywords</div>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {result.keywords.length > 0 ? (
                    result.keywords.slice(0, 6).map((k) => (
                      <span
                        key={k.keyword}
                        className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700"
                      >
                        {k.keyword}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-slate-400">None</span>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* VADER vs Transformer comparison */}
          <Card>
            <CardHeader>
              <h2 className="font-semibold text-slate-900 flex items-center gap-2">
                <Split className="h-4 w-4 text-indigo-600" />
                VADER vs Transformer Comparison
              </h2>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="rounded-lg border border-slate-200 p-4 bg-slate-50">
                <div className="flex items-center justify-between mb-3">
                  <span className="font-semibold text-sm text-slate-900">VADER (Lexicon)</span>
                  <SentimentBadge label={result.vader.label} />
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs text-slate-600">
                  <div>Compound: <strong>{result.vader.scores.compound}</strong></div>
                  <div>Positive: <strong>{result.vader.scores.pos}</strong></div>
                  <div>Negative: <strong>{result.vader.scores.neg}</strong></div>
                  <div>Neutral: <strong>{result.vader.scores.neu}</strong></div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 p-4 bg-slate-50">
                <div className="flex items-center justify-between mb-3">
                  <span className="font-semibold text-sm text-slate-900">
                    {result.transformer.model_name}
                  </span>
                  <SentimentBadge label={result.transformer.label} />
                </div>
                <div className="text-xs text-slate-600 space-y-1">
                  <div>
                    Confidence: <strong>{(result.transformer.confidence * 100).toFixed(1)}%</strong>
                  </div>
                  <div className="break-all text-slate-500">
                    Scores: {JSON.stringify(result.transformer.scores)}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Aspect Breakdown */}
          {result.aspects.length > 0 && (
            <Card>
              <CardHeader>
                <h2 className="font-semibold text-slate-900">Clause & Aspect Breakdown</h2>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {result.aspects.map((asp, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-lg border border-slate-200 p-3"
                  >
                    <div className="min-w-0 pr-3">
                      <div className="font-semibold text-sm text-slate-900">{asp.aspect}</div>
                      <div className="text-xs text-slate-500 truncate">&ldquo;{asp.clause}&rdquo;</div>
                    </div>
                    <SentimentBadge label={asp.label} />
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
