import { NextResponse } from "next/server";

import { requireProjectAccess } from "@/server/auth/api-access";
import { withApiTrace } from "@/server/observability/api-wrapper";
import { generateQueriesRequestSchema } from "@/server/validation/workflow";
import { generateQueriesForProject } from "@/server/workflow/query-service";
import { enforceOrgRateLimit, rateLimitBlockedResponse } from "@/server/security/rate-limit";

type Context = {
  params: Promise<{ projectId: string }>;
};

export const POST = withApiTrace<Context>({ subsystem: "workflow", operation: "queries.generate" }, async function POST(request: Request, { params }: Context) {
  const { projectId } = await params;
  const access = await requireProjectAccess(projectId, { write: true });

  if (!access.ok) {
    return access.response;
  }

  const limited = await enforceOrgRateLimit(access.session, {
    namespace: "ai:queries-generate",
    limit: 30,
    windowMs: 60 * 60_000,
  });
  if (!limited.allowed) {
    return rateLimitBlockedResponse(limited, "Too many query generations. Please wait a moment.");
  }

  const json = await request.json().catch(() => ({}));
  const parsed = generateQueriesRequestSchema.safeParse(json);

  if (!parsed.success || parsed.data.minQueries > parsed.data.maxQueries) {
    return NextResponse.json({ error: "Invalid query generation range." }, { status: 400 });
  }

  try {
    const result = await generateQueriesForProject({
      projectId,
      requestedByUserId: access.session.user.id,
      options: parsed.data,
    });

    return NextResponse.json({
      queries: result.queries,
      promptRunId: result.promptRunIds[0],
      promptRunIds: result.promptRunIds,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Query generation failed." },
      { status: 502 },
    );
  }
});
