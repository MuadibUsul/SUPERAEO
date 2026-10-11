import { NextResponse } from "next/server";

import { writeAuditLog } from "@/server/audit/log";
import { requireProjectAccess } from "@/server/auth/api-access";
import { getPrisma } from "@/server/db";
import { withApiTrace } from "@/server/observability/api-wrapper";
import { syncPrimaryBrandSubject } from "@/server/projects/subject-service";
import { normalizeDomain } from "@/server/utils/domain";
import { updateProjectSchema } from "@/server/validation/projects";

type ProjectContext = {
  params: Promise<{ projectId: string }>;
};

export const GET = withApiTrace<ProjectContext>({ subsystem: "project", operation: "projects.get" }, async function GET(_request: Request, { params }: ProjectContext) {
  const { projectId } = await params;
  const access = await requireProjectAccess(projectId);

  if (!access.ok) {
    return access.response;
  }

  return NextResponse.json({
    project: access.project,
    competitors: access.project.competitors,
  });
});

export const PATCH = withApiTrace<ProjectContext>({ subsystem: "project", operation: "projects.update" }, async function PATCH(request: Request, { params }: ProjectContext) {
  const { projectId } = await params;
  const access = await requireProjectAccess(projectId, { write: true });

  if (!access.ok) {
    return access.response;
  }

  const json = await request.json().catch(() => null);
  const parsed = updateProjectSchema.safeParse(json);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid project payload.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const project = await getPrisma().project.update({
    where: { id: projectId },
    data: {
      name: input.name,
      brandName: input.brandName,
      domain: input.domain ? normalizeDomain(input.domain) : undefined,
      industry: input.industry,
      targetMarket: input.targetMarket,
      language: input.language,
    },
  });
  await syncPrimaryBrandSubject(project, {
    entityType: input.entityType,
    subjectName: input.subjectName,
    websiteUrl: input.websiteUrl,
    category: input.category,
    market: input.market,
    desiredUnderstanding: input.desiredUnderstanding,
    language: input.language,
    comparisons: input.comparisons,
  });

  return NextResponse.json({ project });
});

export const DELETE = withApiTrace<ProjectContext>({ subsystem: "project", operation: "projects.delete" }, async function DELETE(_request: Request, { params }: ProjectContext) {
  const { projectId } = await params;
  const access = await requireProjectAccess(projectId, { write: true });

  if (!access.ok) {
    return access.response;
  }

  await getPrisma().project.update({
    where: { id: projectId },
    data: { deletedAt: new Date() },
  });
  await writeAuditLog({ actorUserId: access.session.user.id, organizationId: access.project.organizationId ?? undefined, action: "project.access_disabled", targetType: "Project", targetId: projectId, metadata: { purgeAfterDays: 30 } });

  return NextResponse.json({
    ok: true,
    message: "Project access disabled. Raw evidence is scheduled for deletion within 30 days.",
  });
});
