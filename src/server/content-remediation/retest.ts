import { z } from "zod";

import { getPrisma } from "@/server/db";
import { createRunRequestSchema } from "@/server/validation/workflow";

const baselineStrategy = z.object({
  modelMatrix: z.array(z.object({
    providerId: z.string(),
    modelId: z.string().nullish(),
    model: z.string().optional(),
  })).optional(),
}).loose();

export async function prepareContentRetest(projectId: string, itemId: string, subjectId?: string) {
  const prisma = getPrisma();
  const item = await prisma.contentRemediationItem.findFirst({
    where: { id: itemId, projectId, status: { in: ["published", "recorded"] } },
    select: { sourceRunId: true, followUpQueries: true },
  });
  if (!item?.sourceRunId || !item.followUpQueries.length) return null;

  const baseline = await prisma.samplingRun.findFirst({
    where: { id: item.sourceRunId, projectId, status: "completed" },
  });
  if (!baseline || (baseline.subjectId && baseline.subjectId !== subjectId)) return null;

  const normalize = (text: string) => text.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  const intended = new Set(item.followUpQueries.map(normalize));
  const questions = await prisma.aeoQuery.findMany({
    where: { projectId, id: { in: baseline.selectedQueryIds } },
    select: { id: true, queryText: true },
  });
  const matched = questions.filter((query) => intended.has(normalize(query.queryText)));
  if (!matched.length) return null;

  const strategy = baselineStrategy.safeParse(baseline.samplingStrategy ?? {});
  if (!strategy.success) return null;
  const modelMatrix = strategy.data.modelMatrix?.map(({ modelId, ...entry }) => ({ ...entry, modelId: modelId ?? undefined }));
  const payload = createRunRequestSchema.safeParse({
    runType: "retest",
    queryIds: matched.map((query) => query.id),
    platforms: baseline.platforms,
    sampleCountPerQuery: baseline.sampleCountPerQuery,
    samplingStrategy: baseline.samplingStrategy ?? undefined,
    modelMatrix,
  });
  return payload.success ? { request: payload.data, queries: matched.map((query) => query.queryText) } : null;
}
