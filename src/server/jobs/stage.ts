import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/server/db";
import { recordTraceEvent } from "@/server/observability/event-log";

type JobMeta = {
  traceId: string | null;
  projectId: string | null;
  runId: string | null;
  jobType: string;
};

/**
 * Read-modify-write of `AnalysisJob.result` under a row lock.
 *
 * The result column is written concurrently by three parties: stage updates
 * (this module), the worker's completion write, and the local inline fallback
 * in the diagnosis start route. All three used to read-merge-overwrite without
 * a lock, so a stage entry written between another writer's read and write was
 * silently lost. Serializing on `FOR UPDATE` makes each merge see the
 * previous writer's result.
 *
 * Returns the job metadata for trace logging, or null when the job vanished.
 */
async function mergeResultLocked(
  where: { analysisJobId?: string; queueJobId?: string },
  patch: (current: Record<string, unknown>) => Record<string, unknown>,
): Promise<JobMeta | null> {
  if (!where.analysisJobId && !where.queueJobId) return null;

  const prisma = getPrisma();
  const meta = await prisma.$transaction(async (tx) => {
    const stub = await tx.analysisJob.findFirst({
      where: where.analysisJobId ? { id: where.analysisJobId } : { queueJobId: where.queueJobId },
      select: { id: true },
    });
    if (!stub) return null;

    await tx.$queryRaw`SELECT id FROM "analysis_jobs" WHERE id = ${stub.id} FOR UPDATE`;

    const job = await tx.analysisJob.findUniqueOrThrow({
      where: { id: stub.id },
      select: { result: true, traceId: true, projectId: true, runId: true, jobType: true },
    });
    const current = asRecord(job.result);

    await tx.analysisJob.update({
      where: { id: stub.id },
      data: {
        result: patch(current) as Prisma.InputJsonValue,
      },
    });

    return {
      traceId: job.traceId,
      projectId: job.projectId,
      runId: job.runId,
      jobType: job.jobType,
    } satisfies JobMeta;
  });

  return meta;
}

/** Merge arbitrary keys into `AnalysisJob.result` (e.g. the worker's `output`). */
export async function mergeAnalysisJobResult(input: {
  analysisJobId?: string;
  queueJobId?: string;
  patch: Record<string, unknown>;
}) {
  return mergeResultLocked(input, (current) => ({ ...current, ...input.patch }));
}

export async function updateAnalysisJobStage(input: {
  analysisJobId?: string;
  stage: string;
  message?: string;
  metadata?: Record<string, unknown>;
}) {
  if (!input.analysisJobId) return;

  const meta = await mergeResultLocked(
    { analysisJobId: input.analysisJobId },
    (current) => {
      const history = Array.isArray(current.stageHistory) ? current.stageHistory : [];
      return {
        ...current,
        currentStage: input.stage,
        stageMessage: input.message,
        stageHistory: [
          ...history,
          {
            stage: input.stage,
            message: input.message,
            metadata: input.metadata,
            at: new Date().toISOString(),
          },
        ],
      };
    },
  );

  await recordTraceEvent({
    traceId: meta?.traceId ?? undefined,
    severity: "info",
    eventType: "job.stage.changed",
    subsystem: "job",
    operation: meta?.jobType ?? "analysis_job",
    status: "running",
    message: input.message,
    projectId: meta?.projectId ?? undefined,
    runId: meta?.runId ?? undefined,
    analysisJobId: input.analysisJobId,
    objectType: "AnalysisJob",
    objectId: input.analysisJobId,
    metadata: { stage: input.stage, ...input.metadata },
  });
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}
