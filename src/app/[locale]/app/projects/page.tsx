import Link from "next/link";
import { ArrowUpRight, FolderKanban, Plus, Search } from "lucide-react";

import { WorkspaceHeading } from "@/components/layout/workspace-heading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { StatusCallout } from "@/components/ui/status-callout";
import { normalizeLocale, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { requirePageSession } from "@/server/auth/session";
import { listProjects } from "@/server/data/projects";
import { formatLimit, getPlanCopy } from "@/server/billing/plans";
import { getOrganizationUsage, type OrganizationUsage } from "@/server/billing/usage-service";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
};

const projectListCopy = {
  "zh-CN": {
    title: "我的项目",
    description: "选择一个项目继续分析，或创建新的品牌、人物、网站与产品观察。",
    emptyTitle: "还没有审计项目",
    emptyMessage: "创建第一个项目，开始记录大模型如何回答与观察对象相关的问题。",
    types: { BRAND: "品牌", PERSON: "人物", WEBSITE: "网站", PRODUCT: "产品" },
    questionMap: "采样问题",
    evidenceBatches: "采样批次",
    comparisonSet: "比较对象",
    databaseUnavailable: "数据库不可用",
    planLabel: "当前套餐",
    renews: (n: number) => `${n} 天后续费`,
    manage: "查看定价",
  },
  en: {
    title: "My projects",
    description: "Continue an existing project, or start observing a brand, person, website, or product.",
    emptyTitle: "No audit projects yet",
    emptyMessage: "Create your first project to record how models answer questions about its subject.",
    types: { BRAND: "Brand", PERSON: "Person", WEBSITE: "Website", PRODUCT: "Product" },
    questionMap: "Sample questions",
    evidenceBatches: "Evidence batches",
    comparisonSet: "Comparison set",
    databaseUnavailable: "Database unavailable",
    planLabel: "Current plan",
    renews: (n: number) => `Renews in ${n} days`,
    manage: "View pricing",
  },
} as const;

export default async function ProjectsPage({ params, searchParams }: PageProps) {
  const { locale: rawLocale } = await params;
  const locale = normalizeLocale(rawLocale);
  const dictionary = getDictionary(locale);
  const copy = projectListCopy[locale];
  const session = await requirePageSession(locale);
  const state = await listProjects(session);
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim() : "";
  const allProjects = state.status === "ready" ? state.data : [];
  const projects = allProjects.filter(project => [project.name, project.brandName, project.industry, project.domain].join(" ").toLowerCase().includes(query.toLowerCase()));
  const organizationId = session.user.memberships[0]?.organizationId ?? null;
  const usage = organizationId ? await getOrganizationUsage(organizationId) : null;
  const zh = locale === "zh-CN";

  return (
    <div className="space-y-6">
      <WorkspaceHeading
        title={copy.title}
        description={copy.description}
        action={
          <Button asChild size="lg" className="rounded-sm">
            <Link href={`/${locale}/app/projects/new`}>
              <Plus aria-hidden />
              {dictionary.app.newProject}
            </Link>
          </Button>
        }
      />

      {state.status !== "ready" ? <StatusCallout title={copy.databaseUnavailable} message={state.message} /> : null}

      {allProjects.length > 0 ? (
        <form role="search" className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-0 grow basis-40 sm:max-w-sm">
            <Search className="pointer-events-none absolute inset-y-0 left-3 my-auto size-4 text-muted-foreground" aria-hidden />
            <Input name="q" type="search" defaultValue={query} aria-label={zh ? "搜索项目" : "Search projects"} placeholder={zh ? "名称、品牌或网址" : "Name, brand, or website"} className="rounded-sm bg-card pl-9" />
          </div>
          <Button type="submit" variant="outline" className="h-10 rounded-sm">{zh ? "搜索" : "Search"}</Button>
          {query ? <Link href={`/${locale}/app/projects`} className="text-xs text-muted-foreground underline underline-offset-4">{zh ? "清除" : "Clear"}</Link> : null}
          <span className="ml-auto w-full font-mono text-xs text-muted-foreground sm:w-auto">{zh ? `${projects.length} 个项目` : `${projects.length} ${projects.length === 1 ? "project" : "projects"}`}</span>
        </form>
      ) : null}
      {query && allProjects.length > 0 && projects.length === 0 ? <p role="status" className="rounded-sm border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">{zh ? "没有找到匹配的项目，请换个关键词。" : "No matching projects. Try another keyword."}</p> : null}
      {state.status === "ready" && allProjects.length === 0 ? (
        <EmptyState title={copy.emptyTitle} message={copy.emptyMessage} />
      ) : null}

      {projects.length > 0 ? (
        <div className="rounded-sm border border-border bg-card">
          <p className="border-b border-border bg-secondary px-4 py-3 font-mono text-xs text-muted-foreground sm:px-5">{zh ? "审计对象" : "Audit subjects"}</p>
          <ul className="divide-y divide-border" aria-label={copy.title}>
            {projects.map((project) => {
              const entityType = project.subjects[0]?.entityType;
              return (
                <li key={project.id}>
                  <Link
                    href={`/${locale}/app/projects/${project.id}/dashboard`}
                    className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 px-4 py-4 transition-colors hover:bg-muted/70 focus-visible:outline-offset-[-3px] sm:gap-x-4 sm:px-5 lg:grid-cols-[40px_minmax(0,1fr)_minmax(240px,30%)_32px]"
                  >
                    <span className="grid size-9 place-items-center self-start rounded-sm border border-border bg-background text-muted-foreground">
                      <FolderKanban className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <h2 className="text-base font-semibold wrap-anywhere sm:text-lg">{project.name}</h2>
                        {entityType ? <Badge variant="outline" className="rounded-sm border-border font-mono text-[10px] text-muted-foreground">{copy.types[entityType]}</Badge> : null}
                      </div>
                      <p className="mt-1 text-sm wrap-anywhere text-muted-foreground">{project.brandName}{project.industry ? ` · ${project.industry}` : ""}</p>
                      {project.domain ? <p className="mt-1 font-mono text-xs wrap-anywhere text-muted-foreground">{project.domain}</p> : null}
                    </div>
                    <dl className="col-span-2 col-start-2 row-start-2 grid grid-cols-3 gap-2 border-t border-border pt-2 lg:col-span-1 lg:col-start-3 lg:row-start-1 lg:border-t-0 lg:pt-0">
                      <ProjectCount label={copy.questionMap} value={project._count.queries} />
                      <ProjectCount label={copy.evidenceBatches} value={project._count.runs} />
                      <ProjectCount label={copy.comparisonSet} value={project._count.competitors} />
                    </dl>
                    <span className="col-start-3 row-start-1 grid size-8 place-items-center self-start rounded-sm border border-transparent text-muted-foreground group-hover:border-border group-hover:text-foreground lg:col-start-4 lg:self-center">
                      <ArrowUpRight className="size-4" aria-hidden />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {usage ? <details className="rounded-sm border border-border bg-card p-4"><summary className="cursor-pointer text-sm text-muted-foreground">{zh ? "套餐与用量" : "Plan & usage"}</summary><div className="mt-4"><PlanUsageStrip usage={usage} locale={locale} copy={copy} /></div></details> : null}
    </div>
  );
}

function PlanUsageStrip({
  usage,
  locale,
  copy,
}: {
  usage: OrganizationUsage;
  locale: Locale;
  copy: (typeof projectListCopy)[Locale];
}) {
  const planCopy = getPlanCopy(locale);
  const planName = planCopy[usage.plan];
  const renewDays = usage.planRenewsInDays;

  return (
    <div className="panel flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex items-center gap-3">
        <span className="rounded-lg bg-primary/10 px-3 py-1.5 text-sm font-semibold text-primary">
          {planName}
        </span>
        <div>
          <div className="text-xs text-faint">{copy.planLabel}</div>
          {renewDays !== null ? <div className="text-sm text-dim">{copy.renews(renewDays)}</div> : null}
        </div>
      </div>

      <div className="grid flex-1 grid-cols-2 gap-4 sm:grid-cols-4 lg:max-w-2xl">
        {usage.metrics.map((metric) => {
          const pct = Math.min(100, Math.round((metric.used / Math.max(1, metric.limit)) * 100));
          const tone = metric.exceeded ? "var(--danger)" : pct >= 80 ? "var(--warning)" : "var(--success)";
          return (
            <div key={metric.key}>
              <div className="flex items-baseline justify-between gap-1 text-xs">
                <span className="text-faint">{planCopy.limitLabels[metric.key]}</span>
                <span className="font-mono text-dim">
                  {metric.used}/{formatLimit(metric.limit, locale)}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full" style={{ width: `${pct}%`, background: tone }} />
              </div>
            </div>
          );
        })}
      </div>

      <Button asChild variant="outline" size="sm" className="shrink-0">
        <Link href={`/${locale}/pricing`}>{copy.manage}</Link>
      </Button>
    </div>
  );
}

function ProjectCount({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex min-w-0 flex-col-reverse justify-end border-l border-border pl-2.5 lg:pl-3">
      <dt className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{label}</dt>
      <dd className="font-mono text-sm font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
