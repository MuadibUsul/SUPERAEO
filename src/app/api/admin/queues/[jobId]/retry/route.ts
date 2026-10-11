import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";

import { requireAdminApiSession } from "@/server/auth/session";
import { getPrisma } from "@/server/db";
import { withApiTrace } from "@/server/observability/api-wrapper";
import { enqueueAnalysisJob, ENQUEUEABLE_JOB_TYPES, isKnownQueueName, type EnqueueableJobType } from "@/server/queue/client";

type Context = {
  params: Promise<{ jobId: string }>;
};

export const POST = withApiTrace<Context>({ subsystem: "admin", operation: "admin.queues.retry" }, async function POST(_request: Request, { params }: Context) {
  const auth = await requireAdminApiSession({ write: true });
  if (!auth.ok) return auth.response;

  const { jobId } = await params;
  const prisma = getPrisma();
  const job = await prisma.analysisJob.findUnique({ where: { id: jobId } });

  if (!job) {
    return NextResponse.json({ error: "Job not found." }, { status: 404 });
  }

  // Retired queues and job types keep their history rows but have no consumer;
  // re-enqueueing them would create a job that can never run.
  if (!isKnownQueueName(job.queueName)) {
    return NextResponse.json({ error: `Queue "${job.queueName}" is retired and cannot accept retries.` }, { status: 409 });
  }
  if (!ENQUEUEABLE_JOB_TYPES.includes(job.jobType as EnqueueableJobType)) {
    return NextResponse.json({ error: `Job type "${job.jobType}" is retired and cannot be retried.` }, { status: 409 });
  }

  const requeued = await enqueueAnalysisJob({
    queueName: job.queueName,
    jobType: job.jobType as EnqueueableJobType,
    projectId: job.projectId ?? undefined,
    runId: job.runId ?? undefined,
    traceId: randomUUID(),
    payload: job.payload as never,
  });

  return NextResponse.json({ job: requeued.analysisJob, redisQueued: requeued.redisQueued });
});
