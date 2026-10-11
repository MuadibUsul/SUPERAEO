"use client";

import dynamic from "next/dynamic";

type SemanticCoverageChartsProps = {
  domains: Array<{ domain: string; coverage: number }>;
  history: Array<{ iteration: number; clusters: number; clusterNovelty: number }>;
  copy: { domains: string; discovery: string; iteration: string; clusters: string; novelty: string };
};

// recharts is only needed on this page and only once it scrolls into view, so
// keep it out of the initial client bundle for the whole app.
const SemanticCoverageCharts = dynamic(
  () => import("./semantic-coverage-charts").then((mod) => mod.SemanticCoverageCharts),
  {
    ssr: false,
    loading: () => <div className="h-72 animate-pulse rounded-lg bg-[var(--muted)]" aria-hidden />,
  },
);

export function SemanticCoverageChartsLazy(props: SemanticCoverageChartsProps) {
  return <SemanticCoverageCharts {...props} />;
}
