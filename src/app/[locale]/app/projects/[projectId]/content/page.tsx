import { notFound } from "next/navigation";

import { contentCopy } from "@/components/content-remediation/copy";
import { ContentWorkspace } from "@/components/content-remediation/workspace";
import { ProjectPageShell } from "@/components/layout/project-page-shell";
import { StatusCallout } from "@/components/ui/status-callout";
import { normalizeLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { canWriteCustomerData } from "@/server/auth/roles";
import { requirePageSession } from "@/server/auth/session";
import { projectTargetUrl } from "@/server/content-remediation/policy";
import { getContentRemediation } from "@/server/content-remediation/service";
import { getProject } from "@/server/data/projects";

export const dynamic = "force-dynamic";

export default async function ContentPage({ params }: {
  params: Promise<{ locale: string; projectId: string }>;
}) {
  const { locale: rawLocale, projectId } = await params;
  const locale = normalizeLocale(rawLocale);
  const copy = contentCopy[locale];
  const session = await requirePageSession(locale);
  const state = await getProject(projectId, session);

  if (state.status !== "ready") {
    return (
      <ProjectPageShell projectId={projectId} locale={locale} title={copy.title}>
        <StatusCallout title={getDictionary(locale).semanticIntelligence.states.databaseUnavailable} message={state.message} />
      </ProjectPageShell>
    );
  }
  if (!state.data) notFound();

  const domain = state.data.domain;
  const origin = domain.includes("://") ? domain.replace(/^http:/i, "https:") : `https://${domain}`;
  const view = await getContentRemediation(projectId, locale);
  const gaps = view.gaps.map((gap) => ({
    ...gap,
    pageUrl: gap.pageUrl ? projectTargetUrl(domain, gap.pageUrl) : undefined,
  }));

  return (
    <ProjectPageShell projectId={projectId} locale={locale} title={copy.title} eyebrow={state.data.brandName} description={copy.description}>
      <ContentWorkspace
        {...view}
        gaps={gaps}
        locale={locale}
        projectId={projectId}
        targetUrl={projectTargetUrl(domain, origin) ?? ""}
        canWrite={canWriteCustomerData(session.role)}
      />
    </ProjectPageShell>
  );
}
