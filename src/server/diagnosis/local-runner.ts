import type { Prisma } from "@/generated/prisma/client";
import { mergeAnalysisJobResult } from "@/server/jobs/stage";
import { normalizeError } from "@/server/observability/errors";
import { withJobTrace } from "@/server/observability/job-wrapper";
import { getQueue, isKnownQueueName } from "@/server/queue/client";
import { getPrisma } from "@/server/db";
import { runFullDiagnosis } from "@/server/diagnosis/diagnosis-service";

/**
 * The local (in-process) diagnosis fallback used when Redis is unavailable or
 * the worker is incompatible in non-production. Mirrors the BullMQ worker's
 * bookkeeping: marks the job running, runs the diagnosis under the job trace,
 * merges the output into the locked result column, and records failure.
 */
export async function runLocalDiagnosisJob(input: {
  analysisJobId: string;
  projectId: string;
  requestedByUserId: string;
  traceId: string;
}) {
  const prisma = getPrisma();
  await prisma.analysisJob.update({
    where: { id: input.analysisJobId },
    data: { status: "running", startedAt: new Date(), attempts: { increment: 1 } },
  });

  try {
    const result = await withJobTrace(
      {
        traceId: input.traceId,
        subsystem: "local_worker",
        operation: "full_diagnosis",
        projectId: input.projectId,
        analysisJobId: input.analysisJobId,
        metadata: { executionMode: "local_background" },
      },
      () =>
        runFullDiagnosis({
          projectId: input.projectId,
          requestedByUserId: input.requestedByUserId,
          analysisJobId: input.analysisJobId,
        }),
    );
    await mergeAnalysisJobResult({
      analysisJobId: input.analysisJobId,
      patch: { output: result as Prisma.InputJsonValue },
    });
    await prisma.analysisJob.update({
      where: { id: input.analysisJobId },
      data: { status: "completed", completedAt: new Date() },
    });
  } catch (error) {
    const normalized = normalizeError(error, {
      errorCode: "FULL_DIAGNOSIS_FAILED",
      message: "审计生成失败，请重试或联系管理员。",
      status: 500,
    });
    await prisma.analysisJob.update({
      where: { id: input.analysisJobId },
      data: {
        status: "failed",
        completedAt: new Date(),
        error: `${normalized.safeMessage} Trace ID: ${input.traceId}`,
      },
    });
  }
}

/** Removes a still-queued BullMQ job before the inline fallback takes over. */
export async function removeQueuedRedisJob(job: { queueName: string; queueJobId: string | null }) {
  if (!job.queueJobId || !isKnownQueueName(job.queueName)) return false;

  try {
    const bullJob = await getQueue(job.queueName).getJob(job.queueJobId);
    if (!bullJob) return false;

    const state = await bullJob.getState();
    if (state === "waiting" || state === "delayed" || state === "prioritized" || state === "waiting-children") {
      await bullJob.remove();
      return true;
    }
  } catch (error) {
    console.error("Failed to remove queued Redis diagnosis job before local fallback", error);
  }

  return false;
}
