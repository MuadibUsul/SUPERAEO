import { NextResponse } from "next/server";
import { z } from "zod";

import { requireProjectAccess } from "@/server/auth/api-access";
import { createCognitionExperiment, listExperimentSummaries } from "@/server/analysis/proof-service";
import { getPrisma } from "@/server/db";
import { withApiTrace } from "@/server/observability/api-wrapper";

type Context = {
  params: Promise<{ projectId: string }>;
};

const createExperimentSchema = z.object({
  name: z.string().trim().min(1).max(120),
  hypothesis: z.string().trim().max(1000).optional(),
  metricKey: z.string().trim().min(1).max(80).optional(),
  queryIds: z.array(z.string().trim().min(1)).optional(),
  sampleCountPerQuery: z.coerce.number().int().min(1).max(5).default(3),
  preregistered: z.boolean().default(true),
  confirmatory: z.boolean().default(false),
  assignments: z
    .array(
      z.object({
        queryId: z.string().trim().min(1),
        arm: z.enum(["treatment", "control"]),
      }),
    )
    .optional(),
});

export const GET = withApiTrace<Context>({ subsystem: "proof", operation: "experiments.list" }, async function GET(_request: Request, { params }: Context) {
  const { projectId } = await params;
  const access = await requireProjectAccess(projectId);
  if (!access.ok) return access.response;

  return NextResponse.json({ experiments: await listExperimentSummaries(projectId) });
});

export const POST = withApiTrace<Context>({ subsystem: "proof", operation: "experiments.create" }, async function POST(request: Request, { params }: Context) {
  const { projectId } = await params;
  const access = await requireProjectAccess(projectId, { write: true });
  if (!access.ok) return access.response;

  const json = await request.json().catch(() => ({}));
  const parsed = createExperimentSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid experiment payload.", details: parsed.error.flatten() }, { status: 400 });
  }

  const subject = access.project.subjects[0] ?? null;
  const queryIds = parsed.data.queryIds?.length
    ? parsed.data.queryIds
    : (
        await getPrisma().aeoQuery.findMany({
          where: { projectId, ...(subject ? { OR: [{ subjectId: subject.id }, { subjectId: null }] } : {}) },
          select: { id: true },
          orderBy: { createdAt: "asc" },
          take: 24,
        })
      ).map((query) => query.id);

  try {
    const experiment = await createCognitionExperiment({
      projectId,
      subjectId: subject?.id,
      name: parsed.data.name,
      hypothesis: parsed.data.hypothesis,
      metricKey: parsed.data.metricKey,
      queryIds,
      assignments: parsed.data.assignments,
      sampleCountPerQuery: parsed.data.sampleCountPerQuery,
      preregistered: parsed.data.preregistered,
      confirmatory: parsed.data.confirmatory,
    });
    return NextResponse.json({ experiment }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Experiment could not be created." },
      { status: 400 },
    );
  }
});
