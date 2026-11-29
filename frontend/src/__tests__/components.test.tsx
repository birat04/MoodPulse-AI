import React from "react";
import { describe, it, expect, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { SentimentBadge, StatusBadge } from "@/components/ui/sentiment-badge";
import LandingPage from "@/app/page";
import ModelEvaluationPage from "@/app/dashboard/model-evaluation/page";

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

describe("MoodPulse AI Frontend Components", () => {
  it("renders SentimentBadge with expected label", () => {
    render(
      <div>
        <SentimentBadge label="Positive" />
        <SentimentBadge label="Mixed" />
      </div>
    );
    expect(screen.getByText("Positive")).toBeInTheDocument();
    expect(screen.getByText("Mixed")).toBeInTheDocument();
  });

  it("renders StatusBadge with expected status", () => {
    render(<StatusBadge status="Completed" />);
    expect(screen.getByText("Completed")).toBeInTheDocument();
  });

  it("renders LandingPage hero and tagline", () => {
    render(<LandingPage />);
    expect(
      screen.getByText("Understand the voice of your audience")
    ).toBeInTheDocument();
    expect(screen.getByText("Dual-Model NLP")).toBeInTheDocument();
    expect(screen.getByText("Brand Comparison")).toBeInTheDocument();
  });

  it("renders ModelEvaluationPage header and controls", () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({ run: null, items: [] }),
    }) as unknown as typeof fetch;

    render(<ModelEvaluationPage />);
    expect(screen.getByText("Model Evaluation")).toBeInTheDocument();
    expect(screen.getByText("Run Evaluation")).toBeInTheDocument();
    expect(screen.getByText("Custom Text Testing")).toBeInTheDocument();
  });
});
