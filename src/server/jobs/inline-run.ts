import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/server/db";
import { enqueueAnalysisJob, getQueueNames, isRedisConfigured } from "@/server/queue/client";

/**
 * Shared enqueue-or-inline state machine for the semantic intelligence build
 * endpoints (opportunities / question territory / semantic nebula).
 *
 * When Redis is available the work is enqueued and the route answers 202; when
 * it is not, the job runs inline in-process: success marks the AnalysisJob
 * completed with the caller's result patch, failure marks it failed and
 * rethrows so withApiTrace records the error.
 */
export type InlineAnalysisOutcome<T> =
  | { queued: true; job: Awaited<ReturnType<typeof enqueueAnalysisJob>>["analysisJob"]; redisQueued: boolean }
  | { queued: false; job: Awaited<ReturnType<typeof enqueueAnalysisJob>>["analysisJob"]; result: T };

export async function runAnalysisJobOrInline<T>(input: {
  jobType: Parameters<typeof enqueueAnalysisJob>[0]["jobType"];
  projectId: string;
  requestedByUserId: string;
  subjectId: string;
  run: (ctx: { analysisJobId: string; traceId: string }) => Promise<T>;
  /** Keys merged into AnalysisJob.result on inline completion. */
  resultPatch: (result: T) => Record<string, unknown>;
}): Promise<InlineAnalysisOutcome<T>> {
  const traceId = randomUUID();
  const job = await enqueueAnalysisJob({
    queueName: getQueueNames().semanticIntelligence,
    jobType: input.jobType,
    projectId: input.projectId,
    traceId,
    payload: {
      projectId: input.projectId,
      subjectId: input.subjectId,
      requestedByUserId: input.requestedByUserId,
      traceId,
    },
  });

  if (isRedisConfigured()) {
    return { queued: true, job: job.analysisJob, redisQueued: job.redisQueued };
  }

  try {
    const result = await input.run({ analysisJobId: job.analysisJob.id, traceId });
    const completedJob = await getPrisma().analysisJob.update({
      where: { id: job.analysisJob.id },
      data: {
        status: "completed",
        completedAt: new Date(),
        result: input.resultPatch(result) as Prisma.InputJsonValue,
      },
    });
    return { queued: false, job: completedJob, result };
  } catch (error) {
    await getPrisma().analysisJob.update({
      where: { id: job.analysisJob.id },
      data: { status: "failed", completedAt: new Date(), error: error instanceof Error ? error.message : "Job failed." },
    });
    throw error;
  }
}
