import { NextResponse } from "next/server";

import { requireProjectAccess } from "@/server/auth/api-access";
import { withApiTrace } from "@/server/observability/api-wrapper";
import { generateKeywordsRequestSchema } from "@/server/validation/workflow";
import { generateSemanticKeywordsForProject } from "@/server/workflow/keyword-service";
import { enforceOrgRateLimit, rateLimitBlockedResponse } from "@/server/security/rate-limit";

type Context = {
  params: Promise<{ projectId: string }>;
};

export const POST = withApiTrace<Context>({ subsystem: "workflow", operation: "keywords.generate" }, async function POST(request: Request, { params }: Context) {
  const { projectId } = await params;
  const access = await requireProjectAccess(projectId, { write: true });

  if (!access.ok) {
    return access.response;
  }

  const limited = await enforceOrgRateLimit(access.session, {
    namespace: "ai:keywords-generate",
    limit: 30,
    windowMs: 60 * 60_000,
  });
  if (!limited.allowed) {
    return rateLimitBlockedResponse(limited, "Too many keyword generations. Please wait a moment.");
  }

  const json = await request.json().catch(() => ({}));
  const parsed = generateKeywordsRequestSchema.safeParse(json);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request.", details: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const result = await generateSemanticKeywordsForProject({
      projectId,
      requestedByUserId: access.session.user.id,
      optionalSeedKeywords: parsed.data.optionalSeedKeywords,
    });

    return NextResponse.json({
      keywords: result.keywords,
      promptRunId: result.promptRunIds[0],
      promptRunIds: result.promptRunIds,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Keyword generation failed." },
      { status: 502 },
    );
  }
});
