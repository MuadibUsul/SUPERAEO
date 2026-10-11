import type { BrandProbe, BrandProbeRun, Prisma } from "@/generated/prisma/client";
import { estimateBatchTokens } from "@/server/ai/pricing";
import { resolveTaskExecutionPlan } from "@/server/ai/execution-policies";
import { executeBatch } from "@/server/brand-probes/batch-executor";
import { getProbeRunConfig } from "@/server/brand-probes/config";
import { buildMicroBatches } from "@/server/brand-probes/micro-batch-builder";
import { RateLimiter } from "@/server/brand-probes/rate-limiter";
import { advanceSemanticExploration, getSemanticExplorationConfig } from "@/server/brand-probes/semantic-exploration-service";
import { ThroughputController, type ThroughputSample } from "@/server/brand-probes/throughput-controller";
import { getPrisma } from "@/server/db";
import { CipError } from "@/server/observability/errors";
import { recordTraceEvent } from "@/server/observability/event-log";

/**
 * Run orchestrator: loads the run, rebuilds the pending probe queue, drives the
 * worker pool with throughput control and stop conditions, and settles the run
 * record. Batch/probe execution lives in batch-executor.ts, persistence in
 * probe-persistence.ts, error classification in retry-policy.ts.
 */
export async function runBrandProbeRun(input: { runId: string; analysisJobId?: string | null }): Promise<BrandProbeRun> {
  const prisma = getPrisma();
  const run = await prisma.brandProbeRun.findUnique({
    where: { id: input.runId },
    include: { project: true, subject: true },
  });
  if (!run) throw new Error("Brand probe run not found.");
  const runRecord = run;
  const semanticExplorationEnabled =
    asRecord(asRecord(runRecord.configJson).semanticExploration).enabled === true ||
    getSemanticExplorationConfig().enabled;

  const config = getProbeRunConfig({
    mode: runRecord.mode,
    executionMode: runRecord.executionMode,
    targetThroughputPerMinute: runRecord.targetThroughputPerMinute,
    microBatchSize: runRecord.microBatchSize,
    requestRateLimit: runRecord.requestRateLimit,
    maxConcurrency: runRecord.maxConcurrency,
    tokensPerMinuteBudget: runRecord.tokensPerMinuteBudget,
  });
  const controller = new ThroughputController(config);
  const explorationConfig = getSemanticExplorationConfig(semanticExplorationEnabled);
  const analysisJob = input.analysisJobId
    ? await prisma.analysisJob.findUnique({ where: { id: input.analysisJobId }, select: { traceId: true } })
    : null;
  const startedAt = Date.now();
  const [completedProbeCount, failedProbeCount] = await Promise.all([
    prisma.brandProbe.count({ where: { runId: runRecord.id, status: "completed" } }),
    prisma.brandProbe.count({ where: { runId: runRecord.id, status: "failed" } }),
  ]);
  const sample: ThroughputSample = {
    completedProbes: completedProbeCount,
    failedProbes: failedProbeCount,
    elapsedMs: 0,
    averageLatencyMs: 0,
    rateLimitErrors: 0,
    jsonFailures: 0,
    retryQueueSize: 0,
    tokensUsedTotal: 0,
  };
  const limiter = new RateLimiter({
    requestsPerMinute: config.requestRateLimit,
    probesPerMinute: config.targetThroughputPerMinute,
    tokensPerMinute: config.tokensPerMinuteBudget,
    maxConcurrency: config.maxConcurrency,
  });

  await prisma.brandProbeRun.update({
    where: { id: runRecord.id },
    data: {
      status: "running",
      startedAt: runRecord.startedAt ?? new Date(),
      currentStage: "PROBE_RUNNING",
      analysisJobId: input.analysisJobId ?? runRecord.analysisJobId,
    },
  });
  await recordTraceEvent({
    severity: "info",
    eventType: "brand_probe.run.started",
    subsystem: "brand_probe",
    operation: "brand_probe_run",
    status: "running",
    projectId: runRecord.projectId,
    analysisJobId: input.analysisJobId ?? runRecord.analysisJobId ?? undefined,
    objectType: "BrandProbeRun",
    objectId: runRecord.id,
    metadata: {
      mode: runRecord.mode,
      executionMode: runRecord.executionMode,
      targetThroughputPerMinute: runRecord.targetThroughputPerMinute,
      microBatchSize: runRecord.microBatchSize,
    },
  });

  const probes = await prisma.brandProbe.findMany({
    where: { runId: runRecord.id, status: { in: ["pending", "queued", "running", "retrying"] } },
    orderBy: [{ zone: "asc" }, { createdAt: "asc" }],
  });
  await prisma.brandProbe.updateMany({ where: { runId: runRecord.id, id: { in: probes.map((probe) => probe.id) } }, data: { status: "queued" } });

  const plan = await resolveTaskExecutionPlan({ task: "brand_semantic_probe_sampling", workUnits: probes.length });
  const batches = await createBatches(
    runRecord.id,
    runRecord.projectId,
    probes,
    config.executionMode === "single" ? 1 : config.microBatchSize,
    config.singleMaxOutputTokens,
    config.batchMaxOutputTokens,
  );
  let cursor = 0;
  let fatalError: string | null = null;
  let tokenBudgetExceeded = false;
  let manualStopRequested = false;
  let lastControlCheck = 0;
  let controlCheck: Promise<void> | null = null;
  const latencies: number[] = [];

  async function refreshControlState() {
    if (Date.now() - lastControlCheck < 1000) return;
    if (controlCheck) return controlCheck;
    lastControlCheck = Date.now();
    controlCheck = (async () => {
      const [freshRun, tracedUsage] = await Promise.all([
        prisma.brandProbeRun.findUnique({ where: { id: runRecord.id }, select: { configJson: true } }),
        analysisJob?.traceId
          ? prisma.aIUsageLog.aggregate({ where: { projectId: runRecord.projectId, traceId: analysisJob.traceId }, _sum: { totalTokens: true, costUsd: true } })
          : null,
      ]);
      const exploration = asRecord(asRecord(freshRun?.configJson).semanticExploration);
      manualStopRequested = typeof exploration.stopRequestedAt === "string";
      const tracedTokens = tracedUsage?._sum.totalTokens ?? sample.tokensUsedTotal;
      const tracedCost = tracedUsage?._sum.costUsd ?? 0;
      tokenBudgetExceeded =
        (explorationConfig.maxTokens > 0 && tracedTokens >= explorationConfig.maxTokens)
        || (explorationConfig.maxCost > 0 && tracedCost >= explorationConfig.maxCost);
    })();
    try {
      await controlCheck;
    } finally {
      controlCheck = null;
    }
  }

  async function worker(workerIndex: number) {
    for (;;) {
      await refreshControlState();
      if (fatalError || tokenBudgetExceeded || manualStopRequested) return;
      const batch = batches[cursor++];
      if (!batch) return;
      const batchProbes = probes.filter((probe) => batch.probeIds.includes(probe.id));
      const estimatedTokens = estimateBatchTokens(batchProbes.map((probe) => probe.prompt), batchProbes.length === 1 ? config.singleMaxOutputTokens : config.batchMaxOutputTokens);
      await limiter.schedule({
        probes: batchProbes.length,
        estimatedTokens,
        task: async () => {
          const lane = plan.lanes[workerIndex % plan.lanes.length];
          const before = Date.now();
          const result = await executeBatch({
            batch,
            probes: batchProbes.map((probe) => ({ ...probe, run: { id: runRecord.id, projectId: runRecord.projectId, subjectId: runRecord.subjectId } })),
            providerId: lane.providerId,
            model: lane.model,
            maxRetries: config.maxRetries,
            maxOutputTokens: batchProbes.length === 1 ? config.singleMaxOutputTokens : config.batchMaxOutputTokens,
            temperature: config.modelTemperature,
            brandAliases: [runRecord.subject?.displayName || runRecord.project.brandName, runRecord.subject?.canonicalName || runRecord.project.brandName],
            semanticExplorationEnabled,
          });
          const latency = Date.now() - before;
          latencies.push(latency);
          sample.completedProbes += result.completed;
          sample.failedProbes += result.failed;
          sample.rateLimitErrors += result.rateLimitErrors;
          sample.jsonFailures += result.jsonFailures;
          sample.tokensUsedTotal += result.tokens;
          if (result.fatalError) fatalError = result.fatalError;
          if (explorationConfig.maxTokens > 0 && sample.tokensUsedTotal >= explorationConfig.maxTokens) {
            tokenBudgetExceeded = true;
          }
          sample.elapsedMs = Date.now() - startedAt;
          sample.averageLatencyMs = Math.round(latencies.reduce((total, item) => total + item, 0) / Math.max(1, latencies.length));
          const state = controller.update(sample, runRecord.totalProbes);
          limiter.update({
            requestsPerMinute: state.requestRateLimit,
            maxConcurrency: state.concurrency,
            probesPerMinute: config.targetThroughputPerMinute,
            tokensPerMinute: config.tokensPerMinuteBudget,
          });
          await prisma.brandProbeRun.update({
            where: { id: runRecord.id },
            data: {
              completedProbes: sample.completedProbes,
              failedProbes: sample.failedProbes,
              actualThroughputPerMinute: state.actualProbesPerMinute,
              currentRequestRateLimit: state.requestRateLimit,
              currentConcurrency: state.concurrency,
              currentBatchSize: state.batchSize,
              backpressureLevel: state.backpressureLevel,
              throttleReason: state.throttleReason,
              schedulerStatsJson: state as unknown as Prisma.InputJsonValue,
            },
          });
        },
      });
    }
  }

  await Promise.all(Array.from({ length: config.maxConcurrency }, (_, index) => worker(index)));

  if (fatalError || tokenBudgetExceeded || manualStopRequested) {
    await prisma.brandProbe.updateMany({
      where: { runId: runRecord.id, status: { in: ["pending", "queued", "running", "retrying"] } },
      data: { status: "skipped" },
    });
  }
  if (fatalError) {
    await prisma.brandProbeRun.update({
      where: { id: runRecord.id },
      data: { status: "failed", currentStage: "PROBE_FAILED", errorMessage: fatalError, finishedAt: new Date() },
    });
    throw new CipError(fatalError, {
      errorCode: "PROVIDER_FATAL_ERROR",
      status: 502,
      nonRetryable: true,
    });
  }

  const exploration = await advanceSemanticExploration({ runId: runRecord.id, analysisJobId: input.analysisJobId, enabled: semanticExplorationEnabled });
  if (exploration.enabled && exploration.continue) {
    return runBrandProbeRun(input);
  }

  const latest = await prisma.brandProbeRun.findUnique({ where: { id: runRecord.id } });
  const status = latest && latest.completedProbes > latest.failedProbes ? "completed" : "failed";
  return prisma.brandProbeRun.update({
    where: { id: runRecord.id },
    data: {
      status,
      currentStage: exploration.enabled ? "SEMANTIC_EXPLORATION_COMPLETED" : "PROBE_COMPLETED",
      finishedAt: new Date(),
    },
  }).then(async (updated) => {
    await recordTraceEvent({
      severity: status === "failed" ? "error" : "info",
      eventType: "brand_probe.run.completed",
      subsystem: "brand_probe",
      operation: "brand_probe_run",
      status,
      projectId: runRecord.projectId,
      analysisJobId: input.analysisJobId ?? runRecord.analysisJobId ?? undefined,
      objectType: "BrandProbeRun",
      objectId: runRecord.id,
      metadata: {
        completedProbes: updated.completedProbes,
        failedProbes: updated.failedProbes,
        actualThroughputPerMinute: updated.actualThroughputPerMinute,
      },
    });
    return updated;
  });
}

async function createBatches(runId: string, projectId: string, probes: BrandProbe[], batchSize: number, singleMaxOutputTokens: number, batchMaxOutputTokens: number) {
  const prisma = getPrisma();
  await prisma.brandProbeBatch.deleteMany({ where: { runId, status: "pending" } });
  const batches = buildMicroBatches(probes.map((probe) => ({ id: probe.id, payload: probe })), batchSize);
  await prisma.brandProbeBatch.createMany({
    data: batches.map((batch, index) => ({
      runId,
      projectId,
      batchIndex: index,
      probeIds: batch.map((item) => item.id),
      batchSize: batch.length,
      status: "pending",
      scheduledAt: new Date(),
      estimatedTokens: estimateBatchTokens(batch.map((item) => item.payload.prompt), batch.length === 1 ? singleMaxOutputTokens : batchMaxOutputTokens),
    })),
  });
  return prisma.brandProbeBatch.findMany({ where: { runId, status: "pending" }, orderBy: { batchIndex: "asc" } });
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
