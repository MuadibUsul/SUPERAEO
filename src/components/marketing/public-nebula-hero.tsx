import { Suspense, type CSSProperties } from "react";

import { demoUniverseNodes } from "@/components/semantic-intelligence/demo-universe";
import type { UniverseNode, UniverseType } from "@/components/semantic-intelligence/universe-adapter";
import type { Locale } from "@/i18n/config";
import type { ResearchFigureCopy } from "@/i18n/research";
import "./public-nebula.css";

type FigureNode = Pick<UniverseNode, "type" | "label" | "strength">;
type FigureCopyProps = { copy: ResearchFigureCopy; locale: Locale };

const groups = [
  { key: "association", x: 32, y: 30 },
  { key: "scenario", x: 70, y: 33 },
  { key: "risk", x: 69, y: 70 },
  { key: "competition", x: 30, y: 67 },
] as const;

const groupByType: Record<UniverseType, (typeof groups)[number]["key"]> = {
  positive: "association", entity: "association", attribute: "association",
  relation: "association", evidence: "association", opportunity: "scenario",
  context: "scenario", activity: "scenario", risk: "risk", competitor: "competition",
};

function SemanticFigure({
  copy, subjectName, nodes,
}: { copy: ResearchFigureCopy; subjectName?: string; nodes: FigureNode[] }) {
  const clusters = groups.map((group, index) => ({
    ...group,
    label: copy.groups[index],
    terms: nodes.filter((node) => groupByType[node.type] === group.key).slice(0, 14),
  }));
  const visibleClusters = clusters.filter((cluster) => cluster.terms.length > 0);

  return (
    <figure className="research-figure" aria-labelledby="research-figure-title" aria-describedby="research-figure-caption">
      <div className="research-figure-header research-label">
        <span id="research-figure-title">{copy.title}</span>
        <span className="research-data-state">{subjectName ? copy.sample : copy.demo}</span>
      </div>

      <div className="research-plot" aria-hidden="true">
        <div className="research-plot-axis" />
        <div className="research-plot-core"><i />{subjectName ?? copy.demoSubject}</div>
        {visibleClusters.map((cluster) => (
            <div key={cluster.key} className={`research-cluster research-cluster-${cluster.key}`}
              style={{ left: `${cluster.x}%`, top: `${cluster.y}%` }}>
              <span className="research-cluster-label">{cluster.label}</span>
              {cluster.terms.map((node, point) => {
                const angle = point * 2.39996323;
                const radius = Math.sqrt(point + 1) * 7.8;
                const style = {
                  "--term-x": `${(50 + Math.cos(angle) * radius).toFixed(2)}%`,
                  "--term-y": `${(50 + Math.sin(angle) * radius).toFixed(2)}%`,
                  "--term-size": `${(2 + node.strength * 5).toFixed(1)}px`,
                } as CSSProperties;
                return <i className="research-term" key={`${node.label}-${point}`} style={style} />;
              })}
            </div>
        ))}
      </div>

      <figcaption id="research-figure-caption">
        {subjectName && <strong>{subjectName}</strong>}
        <p>{subjectName ? copy.sampleCaption : copy.demoCaption}</p>
        <ul className="research-legend research-label">
          {visibleClusters.map((cluster) => (
            <li key={cluster.key} className={`research-cluster-${cluster.key}`}><i aria-hidden="true" />{cluster.label}</li>
          ))}
        </ul>
        <details className="research-terms">
          <summary>{copy.terms}</summary>
          <dl>
            {visibleClusters.map((cluster) => (
              <div key={cluster.key}><dt>{cluster.label}</dt><dd>{cluster.terms.slice(0, 2).map((term) => term.label).join(" · ")}</dd></div>
            ))}
          </dl>
        </details>
      </figcaption>
    </figure>
  );
}

function DemoFigure({ copy, locale }: FigureCopyProps) {
  return <SemanticFigure copy={copy} nodes={demoUniverseNodes(locale)} />;
}

async function FeaturedFigure({ copy, locale }: FigureCopyProps) {
  const { getFeaturedNebula } = await import("@/server/semantic-nebula/featured-nebula");
  const featured = await getFeaturedNebula();
  if (!featured) return <DemoFigure copy={copy} locale={locale} />;
  return <SemanticFigure copy={copy} subjectName={featured.subjectName} nodes={featured.nodes} />;
}

export function PublicNebulaHero({
  copy, locale, mode = "demo",
}: FigureCopyProps & { mode?: "demo" | "published" }) {
  return (
    <div className="research-masthead-art">
      {mode === "published" && process.env.HOME_FEATURED_PROJECT_ID?.trim() ? (
        <Suspense fallback={<DemoFigure copy={copy} locale={locale} />}>
          <FeaturedFigure copy={copy} locale={locale} />
        </Suspense>
      ) : <DemoFigure copy={copy} locale={locale} />}
    </div>
  );
}
