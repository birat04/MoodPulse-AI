import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  FileSpreadsheet,
  GitCompare,
  Layers,
  Sparkles,
} from "lucide-react";

const FEATURES = [
  {
    icon: Sparkles,
    title: "Dual-Model NLP",
    desc: "Compare VADER baseline scores with DistilBERT SST-2 predictions, plus clause-level Mixed sentiment and aspect detection.",
  },
  {
    icon: FileSpreadsheet,
    title: "CSV Batch Import",
    desc: "Drag-and-drop CSVs with custom column mapping, background processing, progress tracking, and formula-safe exports.",
  },
  {
    icon: Layers,
    title: "TF-IDF & Insights",
    desc: "Automatic unigram & bigram keyword extraction with per-sentiment counts and deterministic executive summaries.",
  },
  {
    icon: GitCompare,
    title: "Brand Comparison",
    desc: "Benchmark 2+ brands side by side on mention volume, MoodPulse score (0–100), sentiment split, and top topics.",
  },
];

const STEPS = [
  {
    step: "01",
    title: "Add Your Data",
    desc: "Type text directly, upload a CSV file, or load the 320-post multi-brand Demo dataset.",
  },
  {
    step: "02",
    title: "Run Sentiment & Aspect NLP",
    desc: "Posts are cleaned, scored with VADER & DistilBERT, checked for mixed clauses, and ranked by TF-IDF.",
  },
  {
    step: "03",
    title: "Explore & Export Insights",
    desc: "Inspect trends, keyword splits, brand comparisons, and export clean CSV reports.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-indigo-600 flex items-center justify-center">
              <BarChart3 className="h-4 w-4 text-white" />
            </div>
            <span className="font-bold text-lg tracking-tight">MoodPulse AI</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="text-sm font-medium text-slate-600 hover:text-slate-900 px-3 py-2"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="text-sm font-medium bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors"
            >
              Get Started
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="py-16 sm:py-24 px-4 sm:px-6 bg-gradient-to-b from-white to-slate-50">
          <div className="max-w-4xl mx-auto text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 border border-indigo-200 px-3 py-1 text-xs font-semibold text-indigo-700 mb-6">
              End-to-End Sentiment Analytics
            </span>
            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 mb-5">
              Understand the voice of your audience
            </h1>
            <p className="text-lg text-slate-600 max-w-2xl mx-auto mb-8">
              Analyze customer reviews, feedback, and survey responses with VADER, DistilBERT,
              aspect-level mixed sentiment detection, and TF-IDF keyword intelligence.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <Link
                href="/register"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-indigo-600 text-white px-6 py-3 rounded-lg font-semibold hover:bg-indigo-700 transition-colors"
              >
                Create Free Account
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="w-full sm:w-auto inline-flex items-center justify-center bg-white border border-slate-300 text-slate-700 px-6 py-3 rounded-lg font-semibold hover:bg-slate-50 transition-colors"
              >
                Sign in to Dashboard
              </Link>
            </div>
          </div>
        </section>

        {/* Features */}
        <section className="py-12 px-4 sm:px-6 max-w-6xl mx-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
                >
                  <div className="h-10 w-10 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-semibold text-slate-900 mb-2">{f.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* How it works */}
        <section className="py-12 px-4 sm:px-6 max-w-6xl mx-auto">
          <h2 className="text-2xl font-bold text-center text-slate-900 mb-8">How it works</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {STEPS.map((s) => (
              <div
                key={s.step}
                className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div className="text-xs font-bold text-indigo-600 mb-2">STEP {s.step}</div>
                <h3 className="font-semibold text-slate-900 mb-2">{s.title}</h3>
                <p className="text-sm text-slate-600">{s.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="py-14 px-4 sm:px-6">
          <div className="max-w-4xl mx-auto rounded-2xl bg-slate-950 text-white p-8 sm:p-10 text-center">
            <h2 className="text-2xl sm:text-3xl font-bold mb-3">
              Ready to measure audience sentiment?
            </h2>
            <p className="text-slate-300 mb-6 text-sm sm:text-base">
              Start analyzing text or load the built-in 320-post demo dataset in one click.
            </p>
            <Link
              href="/register"
              className="inline-flex items-center gap-2 bg-indigo-600 text-white px-6 py-3 rounded-lg font-semibold hover:bg-indigo-500 transition-colors"
            >
              Launch MoodPulse AI
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
