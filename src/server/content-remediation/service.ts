import { z } from "zod";

import type { ContentChannel, ContentItem, ContentRemediationView } from "@/lib/content-remediation";
import type { ContentRemediationItem, Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/server/db";
import { getConfiguredChannels, publishApprovedContent, PublishingError, verifyPublishedContent } from "./channels";
import { draftGapContent, listContentGaps } from "./drafting";
import { nextContentStatus, projectTargetUrl, publicationReceipt, type ContentMutation } from "./policy";

type Actor = { userId: string; organizationId: string | null };
type Project = { id: string; domain: string };
type DraftInput = { gapId: string; channel: ContentChannel; targetUrl?: string; locale: "zh-CN" | "en" };
type ExistingMutation =
  | { action: "save"; id: string; version: number; title: string; body: string }
  | { action: "record"; id: string; version: number; publicationUrl: string }
  | { action: Exclude<ContentMutation, "save" | "record">; id: string; version: number };

const publishTimeoutMs = 90_000;
const sourcesSchema = z.array(z.object({ label: z.string(), url: z.string() }));

export class ContentRemediationError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 409 = 409) {
    super(message);
  }
}

function statusOf(row: ContentRemediationItem) {
  if (row.status === "publishing" && Date.now() - row.updatedAt.getTime() > publishTimeoutMs) return "publish_unknown";
  return row.status;
}

function toItem(row: ContentRemediationItem): ContentItem {
  const { id, gapId, channel, title, body, targetUrl, publicationUrl, version, followUpQueries, sourceRunId, backlink } = row;
  const sources = sourcesSchema.safeParse(row.sources);
  return {
    id, gapId, channel, title, body, targetUrl, publicationUrl, version, followUpQueries, sourceRunId, backlink,
    sources: sources.success ? sources.data : [],
    status: statusOf(row),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getContentRemediation(projectId: string, locale: "en" | "zh-CN" = "en"): Promise<ContentRemediationView> {
  const [gaps, items] = await Promise.all([
    listContentGaps(projectId, locale),
    getPrisma().contentRemediationItem.findMany({ where: { projectId }, orderBy: { updatedAt: "desc" }, take: 50 }),
  ]);
  return { gaps, items: items.map(toItem), channels: getConfiguredChannels(projectId) };
}

function auditData(actor: Actor, row: ContentRemediationItem, action: string) {
  return {
    actorUserId: actor.userId,
    organizationId: actor.organizationId ?? undefined,
    action: `content_remediation.${action}`,
    targetType: "ContentRemediationItem",
    targetId: row.id,
    metadata: { projectId: row.projectId, channel: row.channel, status: row.status },
  };
}

export async function generateContent(project: Project, actor: Actor, input: DraftInput) {
  const targetUrl = input.channel !== "wikipedia" && input.targetUrl
    ? projectTargetUrl(project.domain, input.targetUrl)
    : null;
  if (targetUrl === undefined) throw new ContentRemediationError("Use an HTTPS link on this project's domain.", 400);

  const prisma = getPrisma();
  const existing = await prisma.contentRemediationItem.findFirst({
    where: { projectId: project.id, gapId: input.gapId, channel: input.channel, targetUrl, status: "draft" },
    orderBy: { updatedAt: "desc" },
  });
  if (existing) return toItem(existing);

  const draft = await draftGapContent({
    projectId: project.id, gapId: input.gapId, channel: input.channel, locale: input.locale, userId: actor.userId,
  });
  const row = await prisma.$transaction(async (tx) => {
    const item = await tx.contentRemediationItem.create({
      data: { ...draft, projectId: project.id, gapId: input.gapId, channel: input.channel, targetUrl, createdBy: actor.userId },
    });
    await tx.auditLog.create({ data: auditData(actor, item, "generated") });
    return item;
  });
  return toItem(row);
}

async function transition(row: ContentRemediationItem, actor: Actor, data: Prisma.ContentRemediationItemUpdateManyMutationInput, action: string) {
  return getPrisma().$transaction(async (tx) => {
    const where = { id: row.id, projectId: row.projectId, status: row.status, version: row.version };
    const result = await tx.contentRemediationItem.updateMany({ where, data: { ...data, version: { increment: 1 } } });
    if (!result.count) throw new ContentRemediationError("The item changed. Refresh and review the latest version.");
    const updated = await tx.contentRemediationItem.findUniqueOrThrow({ where: { id: row.id } });
    await tx.auditLog.create({ data: auditData(actor, updated, action) });
    return updated;
  });
}

export async function updateContent(project: Project, actor: Actor, input: ExistingMutation): Promise<ContentItem> {
  const row = await getPrisma().contentRemediationItem.findFirst({ where: { id: input.id, projectId: project.id } });
  if (!row) throw new ContentRemediationError("Content item not found.", 404);
  if (row.version !== input.version) throw new ContentRemediationError("The item changed. Refresh and review the latest version.");

  const channel = row.channel === "wordpress" || row.channel === "discourse" ? row.channel : undefined;
  const automatic = channel && getConfiguredChannels(project.id)[channel] ? channel : undefined;
  const status = nextContentStatus(statusOf(row), input.action, !!automatic);
  if (!status) throw new ContentRemediationError("This action is unavailable for the current item.");

  if (input.action === "save") {
    return toItem(await transition(row, actor, { title: input.title, body: input.body }, "edited"));
  }
  if (input.action === "record") {
    const url = publicationReceipt(row.channel, input.publicationUrl);
    if (!url) throw new ContentRemediationError("Enter a direct HTTPS publication link for this channel.", 400);
    return toItem(await transition(row, actor, { status, publicationUrl: url, publishedAt: new Date() }, "recorded"));
  }
  if (input.action === "verify" && automatic && row.externalId && row.targetUrl) {
    const backlink = await verifyPublishedContent({
      projectId: project.id, channel: automatic, externalId: row.externalId, targetUrl: row.targetUrl, publicationUrl: row.publicationUrl,
    }).catch(() => "unknown" as const);
    return toItem(await transition(row, actor, { backlink, checkedAt: new Date() }, "verified"));
  }
  if (input.action === "verify") throw new ContentRemediationError("A platform receipt and target link are required for verification.");

  if (status !== "publishing" || !automatic) {
    return toItem(await transition(row, actor, { status, reviewedBy: actor.userId }, input.action));
  }

  // Claim this exact reviewed version before the external request. An unknown
  // outcome must be reconciled manually instead of submitting the same post twice.
  const pending = await transition(row, actor, { status, reviewedBy: actor.userId }, input.action);
  let result: Awaited<ReturnType<typeof publishApprovedContent>>;
  try {
    result = await publishApprovedContent({
      projectId: project.id, channel: automatic, itemId: row.id, title: row.title, body: row.body,
      targetUrl: row.targetUrl, sources: toItem(row).sources,
    });
  } catch (error) {
    const failure = error instanceof PublishingError && error.outcome === "rejected" ? "publish_failed" : "publish_unknown";
    return toItem(await transition(pending, actor, { status: failure }, failure));
  }
  const backlink = row.targetUrl ? await verifyPublishedContent({
    projectId: project.id, channel: automatic, externalId: result.externalId, targetUrl: row.targetUrl, publicationUrl: result.url,
  }).catch(() => "unknown" as const) : "unknown";
  return toItem(await transition(pending, actor, {
    status: "published",
    externalId: result.externalId,
    publicationUrl: result.url,
    backlink,
    publishedAt: new Date(),
    checkedAt: row.targetUrl ? new Date() : undefined,
  }, "published"));
}
