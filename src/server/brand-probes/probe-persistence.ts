import type { Prisma } from "@/generated/prisma/client";
import type { BrandProbe } from "@/generated/prisma/client";
import { usageNumbers } from "@/server/ai/pricing";
import { isRateLimitError } from "@/server/brand-probes/retry-policy";
import { extractSignals, inferMentionedBrand } from "@/server/brand-probes/signal-extractor";
import type { ProbeResponseJson } from "@/server/brand-probes/types";
import { getPrisma } from "@/server/db";
import { recordTraceEvent } from "@/server/observability/event-log";

export type ProbeWithRun = BrandProbe & {
  run: { id: string; projectId: string; subjectId: string | null };
};

/**
 * One paid probe answer produces three rows (response, signals, probe status
 * flip); they are written in one transaction so a crash cannot leave signals
 * or the status behind a partial response.
 */
export async function persistProbeSuccess(input: {
  probe: ProbeWithRun;
  batchId: string;
  data: ProbeResponseJson;
  result: { rawOutput?: string; providerId?: string; model?: string };
  usage: ReturnType<typeof usageNumbers>;
  latencyMs: number;
  brandAliases: string[];
  retryCount?: number;
}) {
  const prisma = getPrisma();
  const data = {
    ...input.data,
    target_mentioned: inferMentionedBrand(input.data, input.brandAliases),
  };
  const { response, signals } = await prisma.$transaction(async (tx) => {
    const created = await tx.brandProbeResponse.create({
      data: {
        runId: input.probe.runId,
        batchId: input.batchId,
        probeId: input.probe.id,
        projectId: input.probe.projectId,
        subjectId: input.probe.subjectId,
        providerId: input.result.providerId,
        model: input.result.model ?? "unknown",
        prompt: input.probe.prompt,
        rawResponse: input.result.rawOutput,
        parsedJson: data as unknown as Prisma.InputJsonValue,
        inputTokens: input.usage.promptTokens,
        outputTokens: input.usage.completionTokens,
        totalTokens: input.usage.totalTokens,
        cachedInputTokens: input.usage.cachedInputTokens,
        reasoningTokens: input.usage.reasoningTokens,
        costEstimate: input.usage.estimatedCostUsd,
        latencyMs: input.latencyMs,
        retryCount: input.retryCount ?? 0,
      },
    });
    const extracted = extractSignals({
      data,
      runId: input.probe.runId,
      responseId: created.id,
      projectId: input.probe.projectId,
      subjectId: input.probe.subjectId,
      probeId: input.probe.id,
      brandAliases: input.brandAliases,
    });
    if (extracted.length) await tx.extractedSignal.createMany({ data: extracted });
    await tx.brandProbe.update({ where: { id: input.probe.id }, data: { status: "completed" } });
    return { response: created, signals: extracted };
  });
  await recordTraceEvent({
    severity: "info",
    eventType: "brand_probe.probe.succeeded",
    subsystem: "brand_probe",
    operation: "brand_probe_sampling",
    status: "succeeded",
    projectId: input.probe.projectId,
    runId: input.probe.runId,
    promptRunId: "promptRunId" in input.result ? String(input.result.promptRunId) : undefined,
    objectType: "BrandProbe",
    objectId: input.probe.id,
    durationMs: input.latencyMs,
    metadata: {
      batchId: input.batchId,
      responseId: response.id,
      signalCount: signals.length,
      retryCount: input.retryCount ?? 0,
      totalTokens: input.usage.totalTokens,
    },
  });
}

export async function markProbeFailed(
  probe: ProbeWithRun,
  batchId: string,
  model: string,
  error: string,
  rawOutput: string | undefined,
  usage: ReturnType<typeof usageNumbers>,
  latencyMs: number,
  retryCount = 0,
) {
  const prisma = getPrisma();
  await prisma.brandProbeResponse.create({
    data: {
      runId: probe.runId,
      batchId,
      probeId: probe.id,
      projectId: probe.projectId,
      subjectId: probe.subjectId,
      model,
      prompt: probe.prompt,
      rawResponse: rawOutput,
      inputTokens: usage.promptTokens,
      outputTokens: usage.completionTokens,
      totalTokens: usage.totalTokens,
      costEstimate: usage.estimatedCostUsd,
      latencyMs,
      retryCount,
      errorMessage: error,
    },
  });
  await prisma.brandProbe.update({ where: { id: probe.id }, data: { status: "failed" } });
  await recordTraceEvent({
    severity: "error",
    eventType: "brand_probe.probe.failed",
    subsystem: "brand_probe",
    operation: "brand_probe_sampling",
    status: "failed",
    projectId: probe.projectId,
    runId: probe.runId,
    errorCode: isRateLimitError(error) ? "RATE_LIMITED" : "PROBE_RESPONSE_FAILED",
    errorMessage: error,
    objectType: "BrandProbe",
    objectId: probe.id,
    durationMs: latencyMs,
    metadata: {
      batchId,
      retryCount,
      totalTokens: usage.totalTokens,
    },
  });
}
