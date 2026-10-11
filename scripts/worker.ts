import "dotenv/config";
import { UnrecoverableError, Worker } from "bullmq";
import IORedis from "ioredis";
import type { AnalysisJob, Prisma } from "@/generated/prisma/client";

import { getPrisma } from "@/server/db";
import { runFullDiagnosis } from "@/server/diagnosis/diagnosis-service";
import { runBrandProbeRun } from "@/server/brand-probes/probe-runner";
import { mergeAnalysisJobResult } from "@/server/jobs/stage";
import { isNonRetryableError, normalizeError } from "@/server/observability/errors";
import { recordTraceEvent } from "@/server/observability/event-log";
import { withJobTrace } from "@/server/observability/job-wrapper";
import { generateLongTailOpportunitySnapshot, buildQuestionTerritorySnapshot } from "@/server/opportunity/opportunity-service";
import {
  closeQueueConnections,
  type EnqueueableJobType,
  getQueue,
  getQueueNames,
  isKnownQueueName,
  isRedisConfigured,
} from "@/server/queue/client";
import {
  clearWorkerHeartbeat,
  closeWorkerHealthConnection,
  recordWorkerHeartbeat,
  WORKER_PROTOCOL_VERSION,
} from "@/server/queue/worker-health";
import { executeSamplingRun } from "@/server/sampling/execute-run";
import { cleanupRetention } from "@/server/evidence/retention";
import { buildSemanticNebulaSnapshots } from "@/server/semantic-nebula/nebula-service";

if (!isRedisConfigured()) {
  console.error("REDIS_URL is not configured. The BullMQ worker cannot start.");
  process.exit(1);
}

const WORKER_ID = process.env.CIP_WORKER_ID ?? `cip-worker-${process.pid}`;
const WORKER_QUEUES = [getQueueNames().samplingRun, getQueueNames().semanticIntelligence];
const HEARTBEAT_INTERVAL_MS = 10_000;
const STALE_RUNNING_JOB_MS = Number(process.env.WORKER_STALE_RUNNING_JOB_MS ?? 30 * 60 * 1000);

const connection = new IORedis(process.env.REDIS_URL!, {
  maxRetriesPerRequest: null,
});
connection.on("error", (error) => {
  console.error("Worker Redis connection error", error);
});

/**
 * Shared failure tail for both workers: mark the durable job failed with the
 * safe message, record the trace event, and convert non-retryable provider
 * failures into BullMQ UnrecoverableError so attempts are not burned. Always
 * throws.
 */
async function failAnalysisJob(input: {
  job: { id?: string; queueName: string; name: string };
  analysisJob: AnalysisJob | null;
  error: unknown;
  errorCode: string;
  errorMessage: string;
  traceRunId?: string;
}): Promise<never> {
  const normalized = normalizeError(input.error, {
    errorCode: input.errorCode,
    message: input.errorMessage,
    status: 500,
  });
  await getPrisma().analysisJob.updateMany({
    where: { queueJobId: input.job.id },
    data: {
      status: "failed",
      completedAt: new Date(),
      error: `${normalized.safeMessage} Trace ID: ${input.analysisJob?.traceId ?? "unknown"}`,
    },
  });
  await recordTraceEvent({
    traceId: input.analysisJob?.traceId,
    severity: "error",
    eventType: "worker.job.failed",
    subsystem: "worker",
    operation: input.job.name,
    status: "failed",
    error: input.error,
    projectId: input.analysisJob?.projectId ?? undefined,
    runId: input.traceRunId,
    analysisJobId: input.analysisJob?.id,
    metadata: { queueName: input.job.queueName, queueJobId: input.job.id },
  });
  if (isNonRetryableError(input.error)) {
    throw new UnrecoverableError(input.error instanceof Error ? input.error.message : String(input.error));
  }
  throw input.error;
}

const samplingWorker = new Worker(
  getQueueNames().samplingRun,
  async (job) => {
    const payload = job.data as { runId: string; requestedByUserId?: string };
    const prisma = getPrisma();
    await prisma.analysisJob.updateMany({
      where: { queueJobId: job.id },
      data: { status: "running", startedAt: new Date() },
    });
    await prisma.analysisJob.updateMany({
      where: { queueJobId: job.id },
      data: { attempts: { increment: 1 } },
    });
    const analysisJob = await prisma.analysisJob.findFirst({ where: { queueJobId: job.id } });

    try {
      const run = await withJobTrace(
        {
          traceId: analysisJob?.traceId ?? `sampling_run:${payload.runId}`,
          subsystem: "worker",
          operation: "sampling_run",
          projectId: analysisJob?.projectId ?? undefined,
          runId: payload.runId,
          analysisJobId: analysisJob?.id,
          metadata: { queueName: job.queueName, queueJobId: job.id },
        },
        () => executeSamplingRun(payload.runId, payload.requestedByUserId),
      );
      // Merge instead of overwrite: executeSamplingRun may have written stage
      // history to this job's result while it was running.
      await mergeAnalysisJobResult({
        analysisJobId: analysisJob?.id,
        queueJobId: job.id,
        patch: { runId: run.id, status: run.status },
      });
      await prisma.analysisJob.updateMany({
        where: { queueJobId: job.id },
        data: { status: "completed", completedAt: new Date() },
      });
      return run;
    } catch (error) {
      await failAnalysisJob({
        job,
        analysisJob,
        error,
        errorCode: "SAMPLING_WORKER_FAILED",
        errorMessage: "采样任务失败，请重试或联系管理员。",
        traceRunId: payload.runId,
      });
    }
  },
  { connection },
);

type SemanticPayload = {
  projectId: string;
  subjectId?: string;
  runId?: string;
  brandProbeRunId?: string;
  requestedByUserId?: string;
};

type SemanticJobType = Exclude<EnqueueableJobType, "sampling_run">;

/**
 * jobType -> handler catalog for the semantic.intelligence queue. The Record is
 * keyed by every non-sampling enqueueable type, so adding a job to
 * ENQUEUEABLE_JOB_TYPES without a handler fails to compile.
 */
const SEMANTIC_JOB_HANDLERS: Record<SemanticJobType, (input: {
  payload: SemanticPayload;
  analysisJob: AnalysisJob | null;
}) => Promise<unknown>> = {
  full_diagnosis: ({ payload, analysisJob }) =>
    runFullDiagnosis({
      projectId: payload.projectId,
      requestedByUserId: payload.requestedByUserId,
      analysisJobId: analysisJob?.id,
    }),
  brand_probe_run: ({ payload, analysisJob }) => {
    if (!payload.brandProbeRunId) {
      throw new Error("brand_probe_run requires brandProbeRunId.");
    }
    return runBrandProbeRun({
      runId: payload.brandProbeRunId,
      analysisJobId: analysisJob?.id,
    });
  },
  semantic_nebula_build: ({ payload, analysisJob }) =>
    buildSemanticNebulaSnapshots({
      projectId: payload.projectId,
      subjectId: payload.subjectId,
      runId: payload.runId,
      analysisJobId: analysisJob?.id,
    }),
  long_tail_opportunity_generation: ({ payload, analysisJob }) =>
    generateLongTailOpportunitySnapshot({
      projectId: payload.projectId,
      subjectId: payload.subjectId,
      requestedByUserId: payload.requestedByUserId,
      analysisJobId: analysisJob?.id,
    }),
  question_territory_build: ({ payload, analysisJob }) =>
    buildQuestionTerritorySnapshot({
      projectId: payload.projectId,
      subjectId: payload.subjectId,
      analysisJobId: analysisJob?.id,
    }),
};

const semanticWorker = new Worker(
  getQueueNames().semanticIntelligence,
  async (job) => {
    const prisma = getPrisma();
    const analysisJob = await prisma.analysisJob.findFirst({ where: { queueJobId: job.id } });
    await prisma.analysisJob.updateMany({
      where: { queueJobId: job.id },
      data: { status: "running", startedAt: new Date(), attempts: { increment: 1 } },
    });

    try {
      const payload = job.data as {
        projectId: string;
        subjectId?: string;
        runId?: string;
        brandProbeRunId?: string;
        requestedByUserId?: string;
      };
      const result: unknown = await withJobTrace(
        {
          traceId: analysisJob?.traceId ?? `${job.name}:${job.id}`,
          subsystem: "worker",
          operation: job.name,
          projectId: payload.projectId,
          runId: payload.runId,
          analysisJobId: analysisJob?.id,
          metadata: { queueName: job.queueName, queueJobId: job.id, brandProbeRunId: payload.brandProbeRunId },
        },
        async () => {
          const handler = SEMANTIC_JOB_HANDLERS[job.name as SemanticJobType];
          if (!handler) {
            throw new Error(`Unsupported semantic intelligence job: ${job.name}`);
          }
          return handler({ payload, analysisJob });
        },
      );

      await mergeAnalysisJobResult({
        analysisJobId: analysisJob?.id,
        queueJobId: job.id,
        patch: { output: summarizeWorkerOutput(result) },
      });
      await prisma.analysisJob.updateMany({
        where: { queueJobId: job.id },
        data: { status: "completed", completedAt: new Date() },
      });
      return result;
    } catch (error) {
      await failAnalysisJob({
        job,
        analysisJob,
        error,
        errorCode: "SEMANTIC_WORKER_FAILED",
        errorMessage: "语义智能任务失败，请重试或联系管理员。",
        traceRunId: analysisJob?.runId ?? undefined,
      });
    }
  },
  { connection },
);

samplingWorker.on("ready", () => {
  console.log("CIP sampling worker ready.");
  void writeHeartbeat();
});
semanticWorker.on("ready", () => {
  console.log("CIP semantic intelligence worker ready.");
  void writeHeartbeat();
});
samplingWorker.on("failed", (job, error) => console.error(`Job ${job?.id} failed`, error));
semanticWorker.on("failed", (job, error) => console.error(`Job ${job?.id} failed`, error));

let heartbeatInterval: NodeJS.Timeout | null = null;
let shuttingDown = false;

void reconcileStaleRunningJobs().catch((error) => {
  console.error("Failed to reconcile stale running jobs", error);
});
startHeartbeat();
startRetentionSweep();

process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));

function summarizeWorkerOutput(result: unknown) {
  if (Array.isArray(result)) {
    return { ids: result.map((item) => (item && typeof item === "object" && "id" in item ? String(item.id) : null)).filter(Boolean) };
  }
  if (result && typeof result === "object") {
    const record = result as Record<string, unknown>;
    if ("reportId" in record || "semanticNebulaSnapshotIds" in record) {
      return record;
    }
    return {
      snapshotId: idOf(record.snapshot),
      territorySnapshotId: idOf(record.territorySnapshot),
      id: idOf(record),
    };
  }
  return result;
}

function idOf(value: unknown) {
  return value && typeof value === "object" && "id" in value ? String(value.id) : undefined;
}

function startHeartbeat() {
  void writeHeartbeat();
  heartbeatInterval = setInterval(() => void writeHeartbeat(), HEARTBEAT_INTERVAL_MS);
  heartbeatInterval.unref?.();
}

const RETENTION_SWEEP_INTERVAL_MS = 24 * 60 * 60_000;
const RETENTION_SWEEP_START_DELAY_MS = 5 * 60_000;
let retentionInterval: NodeJS.Timeout | null = null;

/**
 * The retention cleanup script was previously only runnable by hand; the worker
 * is the one long-lived process, so it owns the daily sweep. Each sweep is
 * bounded (see retention.ts), so a missed or failing run self-heals on the next
 * one. Sweeps run in-process rather than through the queue because they are
 * maintenance work, not user-visible jobs with stage history.
 */
function startRetentionSweep() {
  setTimeout(() => void runRetentionSweep(), RETENTION_SWEEP_START_DELAY_MS).unref?.();
  retentionInterval = setInterval(() => void runRetentionSweep(), RETENTION_SWEEP_INTERVAL_MS);
  retentionInterval.unref?.();
}

async function runRetentionSweep() {
  try {
    const result = await cleanupRetention();
    console.log("Retention sweep completed", result);
  } catch (error) {
    console.error("Retention sweep failed", error);
  }
}

async function writeHeartbeat() {
  await recordWorkerHeartbeat({
    workerId: WORKER_ID,
    queues: WORKER_QUEUES,
    pid: process.pid,
    version: WORKER_PROTOCOL_VERSION,
  }).catch((error) => {
    console.error("Failed to record worker heartbeat", error);
  });
}

async function reconcileStaleRunningJobs() {
  const prisma = getPrisma();
  const cutoff = new Date(Date.now() - STALE_RUNNING_JOB_MS);
  const staleJobs = await prisma.analysisJob.findMany({
    where: {
      status: "running",
      startedAt: { lt: cutoff },
    },
    orderBy: { startedAt: "asc" },
    take: 100,
  });

  if (staleJobs.length === 0) return;

  let reconciled = 0;
  for (const job of staleJobs) {
    let nextStatus: "queued" | "failed" | null = null;
    let message = "";

    if (job.queueJobId && isKnownQueueName(job.queueName)) {
      const bullJob = await getQueue(job.queueName).getJob(job.queueJobId);
      if (!bullJob) {
        nextStatus = "failed";
        message = "Worker restarted while this job was running and the BullMQ job no longer exists.";
      } else {
        const state = await bullJob.getState();
        if (state === "waiting" || state === "delayed" || state === "prioritized" || state === "waiting-children") {
          nextStatus = "queued";
          message = "Worker restarted; BullMQ returned this job to the queue.";
        } else if (state === "failed") {
          nextStatus = "failed";
          message = "BullMQ marked this job failed while the worker was offline.";
        }
      }
    } else {
      nextStatus = "failed";
      message = "Worker restarted while this job was running and no BullMQ job id was available.";
    }

    if (!nextStatus) continue;

    const data: Prisma.AnalysisJobUpdateInput =
      nextStatus === "queued"
        ? { status: "queued", startedAt: null, error: message }
        : { status: "failed", completedAt: new Date(), error: `${message} Trace ID: ${job.traceId}` };

    await prisma.analysisJob.update({
      where: { id: job.id },
      data,
    });
    await recordTraceEvent({
      traceId: job.traceId,
      severity: nextStatus === "failed" ? "error" : "warn",
      eventType: "worker.job.reconciled",
      subsystem: "worker",
      operation: job.jobType,
      status: nextStatus,
      message,
      projectId: job.projectId ?? undefined,
      runId: job.runId ?? undefined,
      analysisJobId: job.id,
      objectType: "AnalysisJob",
      objectId: job.id,
      metadata: {
        queueName: job.queueName,
        queueJobId: job.queueJobId,
        staleAfterMs: STALE_RUNNING_JOB_MS,
      },
    });
    reconciled += 1;
  }

  if (reconciled > 0) {
    console.warn(`Reconciled ${reconciled} stale running job(s).`);
  }
}

async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}; shutting down CIP worker.`);

  if (heartbeatInterval) {
    clearInterval(heartbeatInterval);
    heartbeatInterval = null;
  }
  if (retentionInterval) {
    clearInterval(retentionInterval);
    retentionInterval = null;
  }

  try {
    await clearWorkerHeartbeat();
    await Promise.allSettled([samplingWorker.close(), semanticWorker.close()]);
    await closeQueueConnections();
    await closeWorkerHealthConnection();
    await connection.quit().catch(() => connection.disconnect(false));
    process.exit(0);
  } catch (error) {
    console.error("Worker shutdown failed", error);
    process.exit(1);
  }
}
