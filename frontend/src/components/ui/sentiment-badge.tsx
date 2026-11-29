import React from "react";
import { cn } from "@/lib/utils";

export function SentimentBadge({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  const styles: Record<string, string> = {
    Positive: "bg-emerald-100 text-emerald-800 border-emerald-200",
    Negative: "bg-rose-100 text-rose-800 border-rose-200",
    Neutral: "bg-slate-100 text-slate-700 border-slate-200",
    Mixed: "bg-amber-100 text-amber-800 border-amber-200",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        styles[label] || "bg-slate-100 text-slate-700 border-slate-200",
        className
      )}
    >
      {label}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    Completed: "bg-emerald-100 text-emerald-800 border-emerald-200",
    Processing: "bg-indigo-100 text-indigo-800 border-indigo-200",
    Pending: "bg-amber-100 text-amber-800 border-amber-200",
    Failed: "bg-rose-100 text-rose-800 border-rose-200",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        styles[status] || "bg-slate-100 text-slate-700 border-slate-200"
      )}
    >
      {status}
    </span>
  );
}
