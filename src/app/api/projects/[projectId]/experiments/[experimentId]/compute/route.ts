import { NextResponse } from "next/server";

import { requireProjectAccess } from "@/server/auth/api-access";
import { computeExperimentResult, finalizeExperimentWavesForRun } from "@/server/analysis/proof-service";
import { getPrisma } from "@/server/db";
import { withApiTrace } from "@/server/observability/api-wrapper";

type Context = {
  params: Promise<{ projectId: string; experimentId: string }>;
};

export const POST = withApiTrace<Context>({ subsystem: "proof", operation: "experiments.compute" }, async function POST(_request: Request, { params }: Context) {
  const { projectId, experimentId } = await params;
  const access = await requireProjectAccess(projectId, { write: true });
  if (!access.ok) return access.response;

  const experiment = await getPrisma().cognitionExperiment.findFirst({
    where: { id: experimentId, projectId },
    include: { waves: true },
  });
  if (!experiment) {
    return NextResponse.json({ error: "Experiment not found." }, { status: 404 });
  }

  for (const wave of experiment.waves) {
    if (wave.runId) await finalizeExperimentWavesForRun(wave.runId);
  }
  const result = await computeExperimentResult(experimentId);
  return NextResponse.json({ result });
});
