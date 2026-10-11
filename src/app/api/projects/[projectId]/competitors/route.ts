import { NextResponse } from "next/server";

import { requireProjectAccess } from "@/server/auth/api-access";
import { getPrisma } from "@/server/db";
import { withApiTrace } from "@/server/observability/api-wrapper";
import { normalizeDomain } from "@/server/utils/domain";
import { createCompetitorSchema } from "@/server/validation/projects";

type CompetitorContext = {
  params: Promise<{ projectId: string }>;
};

export const GET = withApiTrace<CompetitorContext>({ subsystem: "project", operation: "projects.competitors.list" }, async function GET(_request: Request, { params }: CompetitorContext) {
  const { projectId } = await params;
  const access = await requireProjectAccess(projectId);

  if (!access.ok) {
    return access.response;
  }

  const competitors = await getPrisma().competitor.findMany({
    where: { projectId },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({ competitors });
});

export const POST = withApiTrace<CompetitorContext>({ subsystem: "project", operation: "projects.competitors.create" }, async function POST(request: Request, { params }: CompetitorContext) {
  const { projectId } = await params;
  const access = await requireProjectAccess(projectId, { write: true });

  if (!access.ok) {
    return access.response;
  }

  const json = await request.json().catch(() => null);
  const parsed = createCompetitorSchema.safeParse(json);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid competitor payload.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const competitor = await getPrisma().competitor.create({
    data: {
      projectId,
      name: input.name,
      domain: input.domain ? normalizeDomain(input.domain) : null,
      category: input.category || "direct",
    },
  });

  return NextResponse.json({ competitor }, { status: 201 });
});
