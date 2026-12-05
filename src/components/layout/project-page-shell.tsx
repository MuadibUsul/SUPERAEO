import { AuditStatusPanel } from "@/components/diagnosis/audit-status-panel";
import { WorkspaceHeading } from "@/components/layout/workspace-heading";
import { getDictionary } from "@/i18n/dictionaries";

type ProjectPageShellProps = {
  projectId: string;
  locale?: string;
  title: string;
  eyebrow?: string;
  description?: string;
  workflowState?: { competitors: number; keywords: number; queries: number; runs: number; actionItems?: number };
  statusVariant?: "expanded" | "compact";
  children: React.ReactNode;
};

export function ProjectPageShell({ projectId, locale = "zh-CN", title, eyebrow, description, statusVariant = "compact", children }: ProjectPageShellProps) {
  const safeLocale = locale === "en" ? "en" : "zh-CN";
  return <div className="min-w-0 space-y-6">
    <WorkspaceHeading eyebrow={eyebrow} title={title} description={description} />
    <AuditStatusPanel projectId={projectId} locale={safeLocale} copy={getDictionary(safeLocale).auditStatus} variant={statusVariant} activityOnly={statusVariant === "compact"} />
    {children}
  </div>;
}
