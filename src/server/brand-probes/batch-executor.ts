import type { BrandProbeBatch } from "@/generated/prisma/client";
import { allocateUsageAcrossProbes, usageNumbers } from "@/server/ai/pricing";
import { runJsonPrompt } from "@/server/ai/json-executor";
import {
  buildProbeBatchPrompt,
  buildProbeSinglePrompt,
  PROBE_BATCH_PROMPT_NAME,
  PROBE_PROMPT_VERSION,
  PROBE_SINGLE_PROMPT_NAME,
} from "@/server/ai/prompts/probe-executor";
import { getProbeRunConfig } from "@/server/brand-probes/config";
import {
  markProbeFailed,
  persistProbeSuccess,
  type ProbeWithRun,
} from "@/server/brand-probes/probe-persistence";
import {
  backoffMs,
  isFatalProviderError,
  isRateLimitError,
  isRetryableError,
  sleep,
} from "@/server/brand-probes/retry-policy";
import {
  legacyProbeBatchResponseJsonSchema,
  legacyProbeResponseJsonSchema,
  probeBatchResponseJsonSchema,
  probeBatchResponseSchema,
  probeResponseJsonSchema,
  probeResponseSchema,
} from "@/server/brand-probes/types";
import { getPrisma } from "@/server/db";
import { recordTraceEvent } from "@/server/observability/event-log";

export type BatchOutcome = {
  completed: number;
  failed: number;
  tokens: number;
  latencyMs: number;
  jsonFailures: number;
  rateLimitErrors: number;
  error: string | null;
  splitReason: string | null;
  fatalError: string | null;
};

type ExecutorInput = {
  batch: BrandProbeBatch;
  probes: ProbeWithRun[];
  providerId?: string;
  model: string;
  maxRetries: number;
  maxOutputTokens: number;
  temperature: number;
  brandAliases: string[];
  semanticExplorationEnabled: boolean;
};

export async function executeBatch(input: ExecutorInput): Promise<BatchOutcome> {
  const prisma = getPrisma();
  await recordTraceEvent({
    severity: "info",
    eventType: "brand_probe.batch.started",
    subsystem: "brand_probe",
    operation: "brand_probe_batch",
    status: "running",
    projectId: input.batch.projectId,
    objectType: "BrandProbeBatch",
    objectId: input.batch.id,
    metadata: {
      batchIndex: input.batch.batchIndex,
      batchSize: input.probes.length,
      probeIds: input.probes.map((probe) => probe.id),
    },
  });
  await prisma.brandProbeBatch.update({
    where: { id: input.batch.id },
    data: { status: "running", startedAt: new Date() },
  });
  await prisma.brandProbe.updateMany({ where: { id: { in: input.probes.map((probe) => probe.id) } }, data: { status: "running" } });

  const result = input.probes.length === 1
    ? normalizeSingleResult(await executeSingleProbe({ ...input, probe: input.probes[0], retryCount: 0 }))
    : await executeMicroBatch(input);
  await prisma.brandProbeBatch.update({
    where: { id: input.batch.id },
    data: {
      status: result.failed > 0 && result.completed === 0 ? "failed" : "completed",
      completedAt: new Date(),
      actualTokens: result.tokens,
      latencyMs: result.latencyMs,
      errorMessage: result.error,
      splitReason: result.splitReason,
    },
  });
  await recordTraceEvent({
    severity: result.failed > 0 ? "warn" : "info",
    eventType: result.failed > 0 && result.completed === 0 ? "brand_probe.batch.failed" : "brand_probe.batch.completed",
    subsystem: "brand_probe",
    operation: "brand_probe_batch",
    status: result.failed > 0 && result.completed === 0 ? "failed" : "completed",
    projectId: input.batch.projectId,
    durationMs: result.latencyMs,
    errorCode: result.failed > 0 ? "PROBE_BATCH_PARTIAL_FAILURE" : undefined,
    errorMessage: result.error ?? undefined,
    objectType: "BrandProbeBatch",
    objectId: input.batch.id,
    metadata: {
      completed: result.completed,
      failed: result.failed,
      tokens: result.tokens,
      splitReason: result.splitReason,
      rateLimitErrors: result.rateLimitErrors,
      jsonFailures: result.jsonFailures,
    },
  });
  return result;
}

async function executeMicroBatch(input: ExecutorInput): Promise<BatchOutcome> {
  const started = Date.now();
  const { prompt, system } = buildProbeBatchPrompt(input.probes);

  // Batch-level rate-limit handling: keep the batch intact and retry with
  // exponential backoff + jitter before falling back to per-probe splitting.
  const maxBatchRateLimitRetries = Math.min(Math.max(input.maxRetries, 1), 3);
  let rateLimitErrors = 0;

  for (let attempt = 0; ; attempt += 1) {
    const result = await runJsonPrompt({
      projectId: input.batch.projectId,
      subjectId: input.probes[0]?.subjectId ?? undefined,
      providerId: input.providerId,
      model: input.model,
      promptName: PROBE_BATCH_PROMPT_NAME,
      promptVersion: PROBE_PROMPT_VERSION,
      system,
      prompt,
      schema: probeBatchResponseSchema,
      schemaName: "brand_probe_batch_result",
      jsonSchema: input.semanticExplorationEnabled ? probeBatchResponseJsonSchema : legacyProbeBatchResponseJsonSchema,
      maxOutputTokens: input.maxOutputTokens,
      temperature: input.temperature,
      metadata: { batchId: input.batch.id, probeIds: input.probes.map((probe) => probe.id), attempt },
    });
    const usage = usageNumbers(result.usage, result.model ?? input.model);
    const responseUsage = allocateUsageAcrossProbes(usage, input.probes.length);

    if (result.ok) {
      let completed = 0;
      let failed = 0;
      for (const probe of input.probes) {
        const item = result.data.find((entry) => entry.probe_id === probe.id);
        if (!item) {
          failed += 1;
          await markProbeFailed(probe, input.batch.id, input.model, "Batch output missed probe_id.", result.rawOutput, responseUsage, Date.now() - started);
        } else {
          completed += 1;
          await persistProbeSuccess({ probe, batchId: input.batch.id, data: item, result, usage: responseUsage, latencyMs: Date.now() - started, brandAliases: input.brandAliases });
        }
      }
      return { completed, failed, tokens: usage.totalTokens ?? 0, latencyMs: Date.now() - started, jsonFailures: failed, rateLimitErrors, error: null, splitReason: null, fatalError: null };
    }

    if (isFatalProviderError(result.error)) {
      for (const probe of input.probes) {
        await markProbeFailed(probe, input.batch.id, input.model, result.error, result.rawOutput, responseUsage, Date.now() - started);
      }
      return { completed: 0, failed: input.probes.length, tokens: usage.totalTokens ?? 0, latencyMs: Date.now() - started, jsonFailures: 0, rateLimitErrors, error: result.error, splitReason: "fatal_provider_error", fatalError: result.error };
    }

    if (isRateLimitError(result.error)) {
      rateLimitErrors += 1;
      const willRetry = attempt < maxBatchRateLimitRetries;
      await recordTraceEvent({
        severity: "warn",
        eventType: "brand_probe.batch.rate_limited",
        subsystem: "brand_probe",
        operation: "brand_probe_batch",
        status: willRetry ? "retrying" : "failed",
        projectId: input.batch.projectId,
        errorCode: "RATE_LIMITED",
        errorMessage: result.error,
        objectType: "BrandProbeBatch",
        objectId: input.batch.id,
        metadata: { probeIds: input.probes.map((probe) => probe.id), attempt, willRetry },
      });
      if (willRetry) {
        await sleep(backoffMs(attempt));
        continue;
      }
      // Retries exhausted: persist each probe as failed so they don't stay
      // stuck in "running" and the run can complete deterministically.
      for (const probe of input.probes) {
        await markProbeFailed(probe, input.batch.id, input.model, result.error, result.rawOutput, responseUsage, Date.now() - started);
      }
      return { completed: 0, failed: input.probes.length, tokens: usage.totalTokens ?? 0, latencyMs: Date.now() - started, jsonFailures: 0, rateLimitErrors, error: result.error, splitReason: "batch_rate_limited_exhausted", fatalError: null };
    }

    // Non-rate-limit structured error: fall back to per-probe execution.
    await recordTraceEvent({
      severity: "warn",
      eventType: "brand_probe.batch.split_to_single",
      subsystem: "brand_probe",
      operation: "brand_probe_batch",
      status: "retrying",
      projectId: input.batch.projectId,
      errorCode: "STRUCTURED_OUTPUT_ERROR",
      errorMessage: result.error,
      objectType: "BrandProbeBatch",
      objectId: input.batch.id,
      metadata: { probeIds: input.probes.map((probe) => probe.id) },
    });
    let completed = 0;
    let failed = 0;
    let tokens = usage.totalTokens ?? 0;
    let fatalError: string | null = null;
    for (const probe of input.probes) {
      const single = await executeSingleProbe({ ...input, probe, retryCount: 1, maxOutputTokens: getProbeRunConfig().singleMaxOutputTokens });
      completed += single.completed;
      failed += single.failed;
      tokens += single.tokens;
      if (single.fatalError) {
        fatalError = single.fatalError;
        break;
      }
    }
    return { completed, failed, tokens, latencyMs: Date.now() - started, jsonFailures: 1, rateLimitErrors, error: result.error, splitReason: "batch_json_failed_split_to_single", fatalError };
  }
}

async function executeSingleProbe(input: ExecutorInput & { probe: ProbeWithRun; retryCount: number }) {
  const started = Date.now();
  const { prompt, system } = buildProbeSinglePrompt(input.probe);
  let lastError: string | undefined;
  for (let attempt = input.retryCount; attempt <= input.maxRetries; attempt += 1) {
    const result = await runJsonPrompt({
      projectId: input.probe.projectId,
      subjectId: input.probe.subjectId ?? undefined,
      providerId: input.providerId,
      model: input.model,
      promptName: PROBE_SINGLE_PROMPT_NAME,
      promptVersion: PROBE_PROMPT_VERSION,
      system,
      prompt,
      schema: probeResponseSchema,
      schemaName: "brand_probe_result",
      jsonSchema: input.semanticExplorationEnabled ? probeResponseJsonSchema : legacyProbeResponseJsonSchema,
      maxOutputTokens: input.maxOutputTokens,
      temperature: input.temperature,
      metadata: { batchId: input.batch.id, probeId: input.probe.id, attempt },
    });
    const usage = usageNumbers(result.usage, result.model ?? input.model);
    if (result.ok) {
      await persistProbeSuccess({ probe: input.probe, batchId: input.batch.id, data: { ...result.data, probe_id: input.probe.id }, result, usage, latencyMs: Date.now() - started, brandAliases: input.brandAliases, retryCount: attempt });
      return { completed: 1, failed: 0, tokens: usage.totalTokens ?? 0, latencyMs: Date.now() - started, fatalError: null };
    }
    lastError = result.error;
    if (!isRetryableError(result.error) || attempt === input.maxRetries) {
      await markProbeFailed(input.probe, input.batch.id, input.model, result.error, result.rawOutput, usage, Date.now() - started, attempt);
      return { completed: 0, failed: 1, tokens: usage.totalTokens ?? 0, latencyMs: Date.now() - started, fatalError: isFatalProviderError(result.error) ? result.error : null };
    }
    await sleep(backoffMs(attempt));
  }
  await markProbeFailed(input.probe, input.batch.id, input.model, lastError ?? "Probe failed.", undefined, usageNumbers(undefined), Date.now() - started, input.maxRetries);
  return { completed: 0, failed: 1, tokens: 0, latencyMs: Date.now() - started, fatalError: lastError && isFatalProviderError(lastError) ? lastError : null };
}

function normalizeSingleResult(result: { completed: number; failed: number; tokens: number; latencyMs: number; fatalError: string | null }): BatchOutcome {
  return {
    ...result,
    jsonFailures: result.failed,
    rateLimitErrors: 0,
    error: result.failed ? "single_probe_failed" : null,
    splitReason: null,
  };
}
