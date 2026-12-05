"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, ArrowLeft, ArrowUpRight, FolderOpen, GitCompare, KeyRound, LayoutDashboard, ListChecks, Menu, Network, Plus, Search, Settings2, ShieldCheck, Wallet, Waypoints } from "lucide-react";
import { CipMark } from "@/components/brand/cip-mark";
import { LogoutButton } from "@/components/auth/logout-button";
import { ProjectWorkflowNav } from "@/components/layout/project-workflow-nav";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import "./workspace.css";

const adminNav = [
  { key: "overview", href: "/admin", icon: LayoutDashboard },
  { key: "billing", href: "/admin/billing", icon: Wallet },
  { key: "users", href: "/admin/users", icon: Network },
  { key: "organizations", href: "/admin/organizations", icon: GitCompare },
  { key: "projects", href: "/admin/projects", icon: FolderOpen },
  { key: "providers", href: "/admin/ai-providers", icon: KeyRound },
  { key: "models", href: "/admin/models", icon: Settings2 },
  { key: "prompts", href: "/admin/prompts", icon: Search },
  { key: "queues", href: "/admin/queues", icon: ListChecks },
  { key: "routing", href: "/admin/routing", icon: Waypoints },
  { key: "traceLogs", href: "/admin/logs", icon: Activity },
  { key: "usage", href: "/admin/usage", icon: LayoutDashboard },
  { key: "auditLogs", href: "/admin/audit-logs", icon: ShieldCheck },
  { key: "system", href: "/admin/system", icon: Settings2 },
] as const;

export function AppShell({ children, locale, accountEmail, mode }: {
  children: React.ReactNode;
  locale: Locale;
  accountEmail: string;
  mode: "app" | "admin";
}) {
  const pathname = usePathname();
  const dictionary = getDictionary(locale);
  const zh = locale === "zh-CN";
  const isAdmin = mode === "admin";
  const projects = `/${locale}/app/projects`;
  const home = isAdmin ? `/${locale}/admin` : projects;
  const newProject = `${projects}/new`;
  const [projectSegment, workflowSegment] = pathname.startsWith(`${projects}/`) ? pathname.slice(projects.length + 1).split("/") : [];
  const projectId = !isAdmin && projectSegment !== "new" ? projectSegment : undefined;
  const homeLabel = isAdmin ? (zh ? "运营控制台" : "Administration") : (zh ? "我的项目" : "My projects");
  const areaLabel = isAdmin ? homeLabel : (zh ? "研究工作台" : "Research workspace");
  const backToProjects = projectId ? (
    <Link href={home} className="workspace-nav-link mb-3">
      <ArrowLeft className="size-4" aria-hidden />{zh ? "全部项目" : "All projects"}
    </Link>
  ) : null;
  let navigation: React.ReactNode;

  if (isAdmin) {
    navigation = (
      <nav aria-label={zh ? "管理导航" : "Administration"} className="space-y-1">
        {adminNav.map(({ key, href: segment, icon: Icon }) => {
          const href = `/${locale}${segment}`;
          const active = pathname === href || (segment !== "/admin" && pathname.startsWith(`${href}/`));
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined} className="workspace-nav-link">
              <Icon className="size-4 shrink-0" aria-hidden />
              {dictionary.admin[key]}
            </Link>
          );
        })}
      </nav>
    );
  } else if (projectId) {
    navigation = <ProjectWorkflowNav projectId={projectId} segment={workflowSegment || "dashboard"} locale={locale} />;
  } else {
    navigation = (
      <nav aria-label={zh ? "工作台导航" : "Workspace navigation"} className="space-y-1">
        <Link href={home} className="workspace-nav-link" aria-current={pathname === home ? "page" : undefined}>
          <FolderOpen className="size-4" aria-hidden />{homeLabel}
        </Link>
        <Link href={newProject} className="workspace-nav-link" aria-current={pathname === newProject ? "page" : undefined}>
          <Plus className="size-4" aria-hidden />{dictionary.app.newProject}
        </Link>
        <Link href={`/${locale}/app/billing`} className="workspace-nav-link" aria-current={pathname === `/${locale}/app/billing` ? "page" : undefined}>
          <Wallet className="size-4" aria-hidden />{zh ? "套餐与账单" : "Plans & billing"}
        </Link>
      </nav>
    );
  }

  return <div className="workspace-shell">
    <a href="#workspace-content" className="skip-link">{zh ? "跳至主要内容" : "Skip to content"}</a>
    <aside className="workspace-sidebar fixed inset-y-0 left-0 z-30 hidden w-[236px] flex-col border-r border-border lg:flex">
      <Link href={home} className="flex h-[60px] shrink-0 items-center gap-2.5 border-b border-border px-5">
        <span className="flex size-8 items-center justify-center rounded-sm bg-foreground text-background">
          <CipMark size={22} />
        </span>
        <span className="text-base font-semibold tracking-tight">Answerprint</span>
        <span className="border-l border-border pl-2.5 font-mono text-[10px] text-muted-foreground">{areaLabel}</span>
      </Link>
      <div className="min-h-0 flex-1 overflow-y-auto p-3 pt-5">
        {backToProjects}
        {navigation}
      </div>
      <div className="mx-4 shrink-0 border-t border-border py-4">
        <div className="mb-3 flex items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-sm border border-border bg-card font-mono text-xs font-semibold" aria-hidden>
            {accountEmail.slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="block text-xs font-medium">{zh ? "我的账户" : "My account"}</span>
            <span className="block truncate text-[11px] text-muted-foreground" title={accountEmail}>{accountEmail}</span>
          </span>
        </div>
        <LogoutButton locale={locale} label={dictionary.nav.logout} />
      </div>
    </aside>
    <div className="min-w-0 lg:pl-[236px]">
      <header className="sticky top-0 z-20 flex h-[60px] items-center justify-between gap-3 border-b border-border bg-background px-4 sm:px-7 lg:px-9">
        <div className="flex min-w-0 items-center gap-3">
          <details key={pathname} className="lg:hidden" onKeyDown={(event) => {
            if (event.key === "Escape" && event.currentTarget.open) {
              event.currentTarget.open = false;
              event.currentTarget.querySelector("summary")?.focus();
            }
          }}>
            <summary aria-label={zh ? "打开导航菜单" : "Open navigation menu"} className="flex size-10 cursor-pointer list-none items-center justify-center rounded-sm border border-border">
              <Menu className="size-4" aria-hidden />
            </summary>
            <div className="absolute inset-x-0 top-full max-h-[calc(100dvh-60px)] overflow-y-auto border-b border-border bg-card p-4 shadow-md">
              {backToProjects}
              {navigation}
              <div className="mt-5 border-t border-border pt-4"><LogoutButton locale={locale} label={dictionary.nav.logout} /></div>
            </div>
          </details>
          {projectId ? (
            <>
              <Link href={home} className="hidden truncate text-xs text-muted-foreground sm:block">{homeLabel}</Link>
              <span className="hidden text-border-strong sm:block" aria-hidden>/</span>
              <span className="truncate text-xs font-medium">{zh ? "项目工作空间" : "Project workspace"}</span>
            </>
          ) : <span className="truncate text-xs font-medium">{areaLabel}</span>}
        </div>
        <Link href={`/${locale}/methodology`} className="inline-flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
          {zh ? "方法与边界" : "Methodology"}<ArrowUpRight className="size-3" aria-hidden />
        </Link>
      </header>
      <main id="workspace-content" tabIndex={-1} className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-col gap-7 px-4 py-8 outline-none sm:px-7 lg:px-9 lg:py-10">{children}</main>
    </div>
  </div>;
}
