import { NextResponse } from "next/server";

import { requireProjectAccess } from "@/server/auth/api-access";
import { runAnalysisJobOrInline } from "@/server/jobs/inline-run";
import { getPrisma } from "@/server/db";
import { withApiTrace } from "@/server/observability/api-wrapper";
import {
  generateLongTailOpportunitySnapshot,
  getLatestOpportunitySnapshot,
  getLatestQuestionTerritorySnapshot,
} from "@/server/opportunity/opportunity-service";
import { ensurePrimaryProjectSubject } from "@/server/projects/subject-service";
import { enforceOrgRateLimit, rateLimitBlockedResponse } from "@/server/security/rate-limit";

type Context = {
  params: Promise<{ projectId: string }>;
};

export const GET = withApiTrace<Context>({ subsystem: "opportunity", operation: "opportunities.get" }, async function GET(_request: Request, { params }: Context) {
  const { projectId } = await params;
  const access = await requireProjectAccess(projectId);
  if (!access.ok) return access.response;

  const [snapshot, territorySnapshot, latestJob] = await Promise.all([
    getLatestOpportunitySnapshot(projectId),
    getLatestQuestionTerritorySnapshot(projectId),
    getPrisma().analysisJob.findFirst({
      where: { projectId, jobType: "long_tail_opportunity_generation" },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return NextResponse.json({ snapshot, territorySnapshot, latestJob });
});

export const POST = withApiTrace<Context>({ subsystem: "opportunity", operation: "opportunities.generate" }, async function POST(_request: Request, { params }: Context) {
  const { projectId } = await params;
  const access = await requireProjectAccess(projectId, { write: true });

  if (!access.ok) {
    return access.response;
  }

  const limited = await enforceOrgRateLimit(access.session, {
    namespace: "ai:opportunities",
    limit: 20,
    windowMs: 60 * 60_000,
  });
  if (!limited.allowed) {
    return rateLimitBlockedResponse(limited, "Too many opportunity builds. Please wait a moment.");
  }

  if (access.project._count.runs === 0) {
    return NextResponse.json({ error: "Complete at least one sampling run before generating opportunities." }, { status: 409 });
  }

  const subject = await ensurePrimaryProjectSubject(access.project);
  const outcome = await runAnalysisJobOrInline({
    jobType: "long_tail_opportunity_generation",
    projectId,
    requestedByUserId: access.session.user.id,
    subjectId: subject.id,
    run: ({ analysisJobId }) =>
      generateLongTailOpportunitySnapshot({
        projectId,
        subjectId: subject.id,
        requestedByUserId: access.session.user.id,
        analysisJobId,
      }),
    resultPatch: (result) => ({
      opportunitySnapshotId: result.snapshot.id,
      territorySnapshotId: result.territorySnapshot.id,
    }),
  });

  if (outcome.queued) {
    return NextResponse.json({ job: outcome.job, queued: true, redisQueued: outcome.redisQueued }, { status: 202 });
  }

  return NextResponse.json(
    { ...outcome.result, job: outcome.job, queued: false },
    { status: 201 },
  );
});
