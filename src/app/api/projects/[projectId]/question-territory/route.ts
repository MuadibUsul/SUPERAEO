import { NextResponse } from "next/server";

import { requireProjectAccess } from "@/server/auth/api-access";
import { runAnalysisJobOrInline } from "@/server/jobs/inline-run";
import { getPrisma } from "@/server/db";
import { withApiTrace } from "@/server/observability/api-wrapper";
import {
  buildQuestionTerritorySnapshot,
  getLatestQuestionTerritorySnapshot,
} from "@/server/opportunity/opportunity-service";
import { ensurePrimaryProjectSubject } from "@/server/projects/subject-service";
import { enforceOrgRateLimit, rateLimitBlockedResponse } from "@/server/security/rate-limit";

type Context = {
  params: Promise<{ projectId: string }>;
};

export const GET = withApiTrace<Context>({ subsystem: "question_territory", operation: "question_territory.get" }, async function GET(_request: Request, { params }: Context) {
  const { projectId } = await params;
  const access = await requireProjectAccess(projectId);
  if (!access.ok) return access.response;

  const [snapshot, latestJob] = await Promise.all([
    getLatestQuestionTerritorySnapshot(projectId),
    getPrisma().analysisJob.findFirst({
      where: { projectId, jobType: "question_territory_build" },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return NextResponse.json({ snapshot, latestJob });
});

export const POST = withApiTrace<Context>({ subsystem: "question_territory", operation: "question_territory.build" }, async function POST(_request: Request, { params }: Context) {
  const { projectId } = await params;
  const access = await requireProjectAccess(projectId, { write: true });
  if (!access.ok) return access.response;

  const limited = await enforceOrgRateLimit(access.session, {
    namespace: "ai:question-territory",
    limit: 20,
    windowMs: 60 * 60_000,
  });
  if (!limited.allowed) {
    return rateLimitBlockedResponse(limited, "Too many question territory builds. Please wait a moment.");
  }

  const subject = await ensurePrimaryProjectSubject(access.project);
  const outcome = await runAnalysisJobOrInline({
    jobType: "question_territory_build",
    projectId,
    requestedByUserId: access.session.user.id,
    subjectId: subject.id,
    run: ({ analysisJobId }) =>
      buildQuestionTerritorySnapshot({
        projectId,
        subjectId: subject.id,
        analysisJobId,
      }),
    resultPatch: (snapshot) => ({ territorySnapshotId: snapshot.id }),
  });

  if (outcome.queued) {
    return NextResponse.json({ job: outcome.job, queued: true, redisQueued: outcome.redisQueued }, { status: 202 });
  }

  return NextResponse.json(
    { snapshot: outcome.result, job: outcome.job, queued: false },
    { status: 201 },
  );
});
