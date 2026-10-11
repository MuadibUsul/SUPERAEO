import { NextResponse } from "next/server";

import { requireProjectAccess } from "@/server/auth/api-access";
import { getPrisma } from "@/server/db";
import { withApiTrace } from "@/server/observability/api-wrapper";

type CompetitorItemContext = {
  params: Promise<{ projectId: string; competitorId: string }>;
};

export const DELETE = withApiTrace<CompetitorItemContext>({ subsystem: "project", operation: "projects.competitors.delete" }, async function DELETE(
  _request: Request,
  { params }: CompetitorItemContext,
) {
  const { projectId, competitorId } = await params;
  const access = await requireProjectAccess(projectId, { write: true });

  if (!access.ok) {
    return access.response;
  }

  await getPrisma().competitor.deleteMany({
    where: {
      id: competitorId,
      projectId,
    },
  });

  return NextResponse.json({ ok: true });
});
