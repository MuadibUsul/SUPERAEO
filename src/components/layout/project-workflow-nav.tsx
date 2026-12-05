import Link from "next/link";
import { Activity, BookOpen, ChartNoAxesCombined, ChevronDown, FileText, FlaskConical, LayoutDashboard, Orbit, PenLine, Settings2, Target } from "lucide-react";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

export function ProjectWorkflowNav({ projectId, locale, segment }: { projectId: string; locale: Locale; segment: string }) {
  const zh = locale === "zh-CN";
  const labels = getDictionary(locale).app;
  const base = `/${locale}/app/projects/${projectId}`;
  const groups = [
    { title: zh ? "工作空间" : "WORKSPACE", items: [
      { segment: "dashboard", label: zh ? "项目总览" : "Overview", icon: LayoutDashboard },
      { segment: "semantic-nebula", label: labels.semanticNebula, icon: Orbit },
      { segment: "opportunities", label: zh ? "优先行动" : "Priority actions", icon: Target },
      { segment: "content", label: zh ? "内容补强" : "Content remediation", icon: PenLine },
    ] },
    { title: zh ? "分析与验证" : "ANALYZE & VALIDATE", items: [
      { segment: "runs", label: zh ? "采样与复测" : "Sampling & retests", icon: Activity },
      { segment: "evidence", label: labels.evidence, icon: BookOpen },
      { segment: "proof", label: zh ? "效果评估" : "Effect assessment", icon: FlaskConical },
      { segment: "reports", label: labels.reports, icon: FileText },
    ] },
  ];
  const secondary = [
    ["semantic-coverage", labels.coverage], ["question-territory", labels.questionTerritory], ["alerts", labels.alerts],
  ];
  const settings = [["settings", labels.settings], ["entity", labels.entity], ["competitors", labels.competitors], ["keywords", labels.keywords], ["queries", labels.queries]];
  const link = (value: string, label: string) => <Link key={value} href={`${base}/${value}`} aria-current={segment === value ? "page" : undefined} className="workspace-nav-link workspace-nav-link--nested">{label}</Link>;

  return <nav aria-label={zh ? "项目导航" : "Project navigation"} className="space-y-6">
    {groups.map(group => <div key={group.title}>
      <p className="mb-2 px-3 font-mono text-[10px] tracking-[0.1em] text-muted-foreground">{group.title}</p>
      <div className="space-y-1">
        {group.items.map(({ segment: value, label, icon: Icon }) => (
          <Link key={value} href={`${base}/${value}`} aria-current={segment === value ? "page" : undefined} className="workspace-nav-link">
            <Icon className="size-4 shrink-0" aria-hidden />{label}
          </Link>
        ))}
      </div>
    </div>)}
    <div className="space-y-2 border-t border-border pt-4">
      <details key={`analysis-${secondary.some(([s]) => s === segment)}`} open={secondary.some(([s]) => s === segment)} className="group/nav">
        <summary className="workspace-nav-link cursor-pointer list-none"><ChartNoAxesCombined className="size-4" />{zh ? "深入分析" : "Explore analysis"}<ChevronDown className="ml-auto size-3.5 group-open/nav:rotate-180" /></summary>
        {secondary.map(([value, label]) => link(value, label))}
      </details>
      <details key={`settings-${settings.some(([s]) => s === segment)}`} open={settings.some(([s]) => s === segment)} className="group/nav">
        <summary className="workspace-nav-link cursor-pointer list-none"><Settings2 className="size-4" />{zh ? "项目设置" : "Project settings"}<ChevronDown className="ml-auto size-3.5 group-open/nav:rotate-180" /></summary>
        {settings.map(([value, label]) => link(value, label))}
      </details>
    </div>
  </nav>;
}
