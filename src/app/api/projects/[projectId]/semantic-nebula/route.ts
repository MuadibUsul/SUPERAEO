import { NextResponse } from "next/server";

import { requireProjectAccess } from "@/server/auth/api-access";
import { runAnalysisJobOrInline } from "@/server/jobs/inline-run";
import { getPrisma } from "@/server/db";
import { withApiTrace } from "@/server/observability/api-wrapper";
import { ensurePrimaryProjectSubject } from "@/server/projects/subject-service";
import { buildSemanticNebulaSnapshots, getLatestSemanticNebulaSnapshots } from "@/server/semantic-nebula/nebula-service";
import { enforceOrgRateLimit, rateLimitBlockedResponse } from "@/server/security/rate-limit";

type Context = {
  params: Promise<{ projectId: string }>;
};

export const GET = withApiTrace<Context>({ subsystem: "semantic_nebula", operation: "semantic_nebula.get" }, async function GET(_request: Request, { params }: Context) {
  const { projectId } = await params;
  const access = await requireProjectAccess(projectId);
  if (!access.ok) return access.response;

  const snapshots = await getLatestSemanticNebulaSnapshots({ projectId });
  const latestJob = await getPrisma().analysisJob.findFirst({
    where: { projectId, jobType: "semantic_nebula_build" },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ snapshots, latestJob });
});

export const POST = withApiTrace<Context>({ subsystem: "semantic_nebula", operation: "semantic_nebula.build" }, async function POST(_request: Request, { params }: Context) {
  const { projectId } = await params;
  const access = await requireProjectAccess(projectId, { write: true });
  if (!access.ok) return access.response;

  const limited = await enforceOrgRateLimit(access.session, {
    namespace: "ai:semantic-nebula",
    limit: 20,
    windowMs: 60 * 60_000,
  });
  if (!limited.allowed) {
    return rateLimitBlockedResponse(limited, "Too many nebula builds. Please wait a moment.");
  }

  if (access.project._count.runs === 0) {
    return NextResponse.json({ error: "Complete at least one sampling run before building semantic nebula." }, { status: 409 });
  }

  const subject = await ensurePrimaryProjectSubject(access.project);
  const outcome = await runAnalysisJobOrInline({
    jobType: "semantic_nebula_build",
    projectId,
    requestedByUserId: access.session.user.id,
    subjectId: subject.id,
    run: ({ analysisJobId }) =>
      buildSemanticNebulaSnapshots({
        projectId,
        subjectId: subject.id,
        analysisJobId,
      }),
    resultPatch: (snapshots) => ({ snapshotIds: snapshots.map((snapshot) => snapshot.id) }),
  });

  if (outcome.queued) {
    return NextResponse.json({ job: outcome.job, queued: true, redisQueued: outcome.redisQueued }, { status: 202 });
  }

  return NextResponse.json(
    { snapshots: outcome.result, job: outcome.job, queued: false },
    { status: 201 },
  );
});
