import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { NextResponse } from "next/server";

import { normalizeLocale } from "@/i18n/config";
import { requireProjectAccess } from "@/server/auth/api-access";
import { auditQuotaMessage, reserveDiagnosisAudit } from "@/server/billing/usage-service";
import { getPrisma, isDatabaseConfigured } from "@/server/db";
import { runFullDiagnosis } from "@/server/diagnosis/diagnosis-service";
import { mergeAnalysisJobResult } from "@/server/jobs/stage";
import { normalizeError } from "@/server/observability/errors";
import { withJobTrace } from "@/server/observability/job-wrapper";
import { withApiTrace } from "@/server/observability/api-wrapper";
import { enqueueReservedAnalysisJob, getQueue, getQueueNames, isKnownQueueName, isRedisConfigured } from "@/server/queue/client";
import { getWorkerHealth, isWorkerVersionCompatible, WORKER_PROTOCOL_VERSION } from "@/server/queue/worker-health";
import { enforceOrgRateLimit, rateLimitBlockedResponse } from "@/server/security/rate-limit";

type Context = {
  params: Promise<{ projectId: string }>;
};

export const POST = withApiTrace<Context>({ subsystem: "diagnosis", operation: "diagnosis.start" }, async function POST(_request: Request, { params }: Context) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  const { projectId } = await params;
  const access = await requireProjectAccess(projectId, { write: true });
  if (!access.ok) return access.response;

  // A diagnosis is the most expensive authenticated action in the product; the
  // org bucket throttles accidental double-clicks as well as scripted abuse.
  const limited = await enforceOrgRateLimit(access.session, {
    namespace: "ai:diagnosis-start",
    limit: 10,
    windowMs: 60 * 60_000,
  });
  if (!limited.allowed) {
    return rateLimitBlockedResponse(limited, "Too many diagnosis starts for this organization. Please wait before retrying.");
  }

  // In production a long-running diagnosis must run on a durable queue. Falling
  // back to an in-process background task there risks losing the job on deploy
  // or instance recycle, so require Redis (or an explicit opt-in) instead of
  // silently degrading. Local development keeps the in-process path.
  if (!isRedisConfigured() && process.env.NODE_ENV === "production" && process.env.ALLOW_LOCAL_DIAGNOSIS !== "true") {
    return NextResponse.json(
      { error: "Background processing is not available. Configure REDIS_URL to run diagnosis." },
      { status: 503 },
    );
  }

  const redisConfigured = isRedisConfigured();
  const workerHealth = redisConfigured ? await getWorkerHealth() : null;
  const workerCompatible = !redisConfigured || isWorkerVersionCompatible(workerHealth);
  if (redisConfigured && !workerCompatible && process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: `Background worker is unavailable or outdated. Expected worker protocol ${WORKER_PROTOCOL_VERSION}.` },
      { status: 503 },
    );
  }
  const shouldRunInline = !redisConfigured || (!workerCompatible && process.env.NODE_ENV !== "production");
  if (!access.project.organizationId) {
    return NextResponse.json({ error: "Project is not assigned to an organization." }, { status: 409 });
  }

  const traceId = randomUUID();
  const payload = {
    projectId,
    requestedByUserId: access.session.user.id,
    traceId,
  } satisfies Prisma.InputJsonObject;
  const reservation = await reserveDiagnosisAudit({
    organizationId: access.project.organizationId,
    projectId,
    queueName: getQueueNames().semanticIntelligence,
    traceId,
    payload,
  });

  if (reservation.status === "organization_missing") {
    return NextResponse.json({ error: "Organization not found." }, { status: 409 });
  }

  if (reservation.status === "organization_busy") {
    return NextResponse.json(
      {
        error: "Another audit in this organization is already running. One active audit per organization.",
        activeProjectId: reservation.job.projectId,
      },
      { status: 409 },
    );
  }

  if (reservation.status === "denied") {
    const locale = normalizeLocale(access.session.user.preferredLocale ?? "en");
    return NextResponse.json(
      {
        error: auditQuotaMessage(reservation, locale),
        code: "AUDIT_QUOTA_REACHED",
        limit: reservation.limit,
        used: reservation.used,
      },
      { status: 402 },
    );
  }

  if (reservation.status === "existing") {
    const activeJob = reservation.job;
    const activeJobInlineFallback = shouldRunInline && activeJob.status === "queued";
    if (activeJobInlineFallback) {
      await removeQueuedRedisJob(activeJob);
      void runLocalDiagnosisJob({
        analysisJobId: activeJob.id,
        projectId,
        requestedByUserId: access.session.user.id,
        traceId: activeJob.traceId,
      });
    }

    return NextResponse.json(
      {
        job: activeJob,
        queued: activeJob.status !== "completed",
        workerAlive: workerCompatible,
        executionMode: activeJobInlineFallback
          ? "local_background"
          : redisConfigured && !workerCompatible
            ? "queued_no_worker"
            : "redis_queue",
      },
      { status: 202 },
    );
  }

  const job = await enqueueReservedAnalysisJob({
    analysisJob: reservation.job,
    enqueueToRedis: !shouldRunInline,
  });

  if (shouldRunInline) {
    void runLocalDiagnosisJob({
      analysisJobId: job.analysisJob.id,
      projectId,
      requestedByUserId: access.session.user.id,
      traceId,
    });
  }

  return NextResponse.json(
    {
      job: job.analysisJob,
      queued: true,
      redisQueued: job.redisQueued,
      workerAlive: workerCompatible,
      executionMode: shouldRunInline
        ? "local_background"
        : redisConfigured && !workerCompatible
          ? "queued_no_worker"
          : "redis_queue",
    },
    { status: 202 },
  );
});

async function removeQueuedRedisJob(job: { queueName: string; queueJobId: string | null }) {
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

async function runLocalDiagnosisJob(input: {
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
