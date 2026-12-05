import { NextResponse } from "next/server";
import { z } from "zod";

import { contentChannels } from "@/lib/content-remediation";
import { requireProjectAccess } from "@/server/auth/api-access";
import { ContentDraftError } from "@/server/content-remediation/drafting";
import { ContentRemediationError, generateContent, getContentRemediation, updateContent } from "@/server/content-remediation/service";
import { withApiTrace } from "@/server/observability/api-wrapper";
import { enforceOrgRateLimit, rateLimitBlockedResponse } from "@/server/security/rate-limit";

type Context = { params: Promise<{ projectId: string }> };
const itemVersion = { id: z.string().min(1).max(100), version: z.number().int().nonnegative() };
const mutation = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("generate"),
    gapId: z.string().trim().min(1).max(300),
    channel: z.enum(contentChannels),
    targetUrl: z.string().trim().max(2048).optional(),
    locale: z.enum(["zh-CN", "en"]),
  }),
  z.object({
    action: z.literal("save"), ...itemVersion,
    title: z.string().trim().min(1).max(160),
    body: z.string().trim().min(1).max(16_000),
  }),
  z.object({ action: z.literal("record"), ...itemVersion, publicationUrl: z.string().trim().min(1).max(2048) }),
  z.object({ action: z.enum(["approve", "reject", "retry", "verify"]), ...itemVersion }),
]);

export const GET = withApiTrace<Context>({ subsystem: "content", operation: "content.list" }, async function GET(request, { params }) {
  const { projectId } = await params;
  const access = await requireProjectAccess(projectId);
  if (!access.ok) return access.response;
  const locale = new URL(request.url).searchParams.get("locale") === "zh-CN" ? "zh-CN" : "en";
  return NextResponse.json(await getContentRemediation(projectId, locale), { headers: { "Cache-Control": "private, no-store" } });
});

export const POST = withApiTrace<Context>({ subsystem: "content", operation: "content.update" }, async function POST(request, { params }) {
  const { projectId } = await params;
  const access = await requireProjectAccess(projectId, { write: true });
  if (!access.ok) return access.response;
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return NextResponse.json({ error: "Use application/json." }, { status: 415 });
  }
  const result = mutation.safeParse(await request.json().catch(() => null));
  if (!result.success) return NextResponse.json({ error: "Invalid content workflow request." }, { status: 400 });
  const input = result.data;
  if (["generate", "approve", "retry", "verify"].includes(input.action)) {
    const limited = await enforceOrgRateLimit(access.session, {
      namespace: `content:${input.action === "retry" ? "approve" : input.action}`,
      limit: input.action === "verify" ? 30 : 12,
      windowMs: 60 * 60_000,
    });
    if (!limited.allowed) return rateLimitBlockedResponse(limited, "Please wait before trying again.");
  }
  const actor = { userId: access.session.user.id, organizationId: access.project.organizationId };
  try {
    const item = input.action === "generate"
      ? await generateContent(access.project, actor, input)
      : await updateContent(access.project, actor, input);
    return NextResponse.json({ item });
  } catch (error) {
    if (error instanceof ContentRemediationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof ContentDraftError) {
      const status = error.code === "gap_not_found" ? 404 : error.code === "provider_unavailable" ? 503 : 422;
      return NextResponse.json({ error: error.message }, { status });
    }
    throw error;
  }
});
