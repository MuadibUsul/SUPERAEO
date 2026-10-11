import { NextResponse } from "next/server";

import { createSemanticCoverageSnapshot } from "@/server/analysis/semantic-coverage";
import { requireProjectAccess } from "@/server/auth/api-access";
import { getPrisma } from "@/server/db";
import { withApiTrace } from "@/server/observability/api-wrapper";
import { enforceOrgRateLimit, rateLimitBlockedResponse } from "@/server/security/rate-limit";

type Context = {
  params: Promise<{ projectId: string }>;
};

export const GET = withApiTrace<Context>({ subsystem: "semantic_coverage", operation: "semantic_coverage.get" }, async function GET(_request: Request, { params }: Context) {
  const { projectId } = await params;
  const access = await requireProjectAccess(projectId);
  if (!access.ok) return access.response;

  const snapshot = await getPrisma().semanticCoverageSnapshot.findFirst({
    where: { projectId },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ snapshot });
});

export const POST = withApiTrace<Context>({ subsystem: "semantic_coverage", operation: "semantic_coverage.create" }, async function POST(_request: Request, { params }: Context) {
  const { projectId } = await params;
  const access = await requireProjectAccess(projectId, { write: true });
  if (!access.ok) return access.response;

  const limited = await enforceOrgRateLimit(access.session, {
    namespace: "ai:semantic-coverage",
    limit: 20,
    windowMs: 60 * 60_000,
  });
  if (!limited.allowed) {
    return rateLimitBlockedResponse(limited, "Too many coverage snapshots. Please wait a moment.");
  }

  if (access.project._count.runs === 0) {
    return NextResponse.json(
      { error: "Complete at least one sampling run before generating semantic coverage." },
      { status: 409 },
    );
  }

  const snapshot = await createSemanticCoverageSnapshot(projectId);
  return NextResponse.json({ snapshot });
});
