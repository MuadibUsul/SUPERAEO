import { createHash } from "node:crypto";
import { isIP } from "node:net";

import { z } from "zod";

import type { ContentChannel, ContentItem, ContentSource } from "@/lib/content-remediation";
import { assertSafeSourceUrl } from "@/server/evidence/source-verifier";

export type AutomaticChannel = "wordpress" | "discourse";
type BacklinkResult = ContentItem["backlink"];

export class PublishingError extends Error {
  constructor(readonly outcome: "rejected" | "unknown", message: string) {
    super(message);
  }
}

const credential = z.string().trim().min(1).refine((value) =>
  [...value].every((character) => character >= " " && character <= "~"),
);
const wordpressConfig = z.object({
  baseUrl: z.string(),
  username: credential.refine((value) => !value.includes(":")),
  applicationPassword: credential,
});
const discourseConfig = z.object({
  baseUrl: z.string(),
  apiUsername: credential,
  apiKey: credential,
  categoryId: z.number().int().positive(),
});
const projectConfig = z.object({ wordpress: z.unknown().optional(), discourse: z.unknown().optional() });
const configuredProjects = z.record(z.string(), z.unknown());
const postId = z.number().int().positive();
const wordpressPost = z.object({
  id: postId,
  status: z.string(),
  link: z.string(),
  content: z.object({ rendered: z.string(), protected: z.boolean().optional() }).optional(),
});
const discoursePost = z.object({ id: postId, topic_id: postId, cooked: z.string().optional() });
const discoursePublicPost = discoursePost.partial({ topic_id: true });
const definitiveRejections = new Set([400, 401, 403, 404, 405, 413, 415, 422, 429]);
const maxResponseBytes = 1_048_576;

type Destination =
  | ({ channel: "wordpress"; base: URL } & z.infer<typeof wordpressConfig>)
  | ({ channel: "discourse"; base: URL } & z.infer<typeof discourseConfig>);

type Transport = {
  assertSafeUrl: (url: string) => Promise<URL>;
  fetch: typeof fetch;
};

const network: Transport = {
  assertSafeUrl: assertSafeSourceUrl,
  fetch: (...args) => fetch(...args),
};

function webUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) return url;
  } catch {
    // Reject malformed addresses.
  }
  return null;
}

function publicHttpsUrl(value: string) {
  const url = webUrl(value);
  if (!url || url.protocol !== "https:" || url.port) return null;
  const host = url.hostname.replace(/\.$/, "");
  if (isIP(host.replace(/^\[|\]$/g, "")) || !host.includes(".") || /\.(localhost|local|internal|invalid|test|example|onion)$/i.test(host)) return null;
  return url;
}

function trustedBase(value: string) {
  const url = publicHttpsUrl(value);
  if (!url || url.search || url.hash) return null;
  url.pathname = url.pathname.replace(/\/*$/, "/");
  return url;
}

function getProjectConfig(projectId: string) {
  try {
    const projects = configuredProjects.safeParse(JSON.parse(process.env.CONTENT_PUBLISH_DESTINATIONS ?? "{}"));
    if (!projects.success || !Object.hasOwn(projects.data, projectId)) return undefined;
    return projectConfig.safeParse(projects.data[projectId]).data;
  } catch {
    return undefined;
  }
}

function getDestination(project: ReturnType<typeof getProjectConfig>, channel: AutomaticChannel): Destination | null {
  if (channel === "wordpress") {
    const parsed = wordpressConfig.safeParse(project?.wordpress);
    const base = parsed.success && trustedBase(parsed.data.baseUrl);
    return parsed.success && base ? { channel, base, ...parsed.data } : null;
  }
  const parsed = discourseConfig.safeParse(project?.discourse);
  const base = parsed.success && trustedBase(parsed.data.baseUrl);
  return parsed.success && base ? { channel, base, ...parsed.data } : null;
}

export function isAutomaticChannel(channel: string): channel is AutomaticChannel {
  return channel === "wordpress" || channel === "discourse";
}

export function getConfiguredChannels(projectId: string) {
  const config = getProjectConfig(projectId);
  return {
    wordpress: Boolean(getDestination(config, "wordpress")),
    discourse: Boolean(getDestination(config, "discourse")),
  };
}

const htmlEntities: Record<string, string> = {
  "&": "&amp;", '"': "&quot;", "'": "&#39;", "<": "&lt;", ">": "&gt;", "[": "&#91;", "]": "&#93;",
};

function escapeHtml(value: string) {
  return value.replace(/[&"'<>\[\]]/g, (character) => htmlEntities[character]);
}

function escapeMarkdownText(value: string) {
  return escapeHtml(value.replace(/[\\`*_#~|]/g, "\\$&"));
}

function publishedTarget(url: string | null) {
  if (url === null) return null;
  const target = webUrl(url);
  if (!target) throw new PublishingError("rejected", "Invalid content link.");
  return target;
}

function distinctSources(sources: readonly ContentSource[], target: URL | null) {
  const seen = new Set(target ? [withoutFragment(target)] : []);
  const result: ContentSource[] = [];
  for (const { label, url } of sources) {
    const parsed = publicHttpsUrl(url);
    if (!parsed) continue;
    const key = withoutFragment(parsed);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ label: label.replace(/\s+/g, " ").trim() || parsed.href, url: parsed.href });
    if (result.length === 6) break;
  }
  return result;
}

function makePost(destination: Destination, { title, body, itemId, sources = [] }: PublishInput, target: URL | null): {
  url: URL;
  auth: Record<string, string>;
  payload: Record<string, unknown>;
} {
  const references = distinctSources(sources, target);
  if (destination.channel === "wordpress") {
    const paragraphs = escapeHtml(body).split(/\r?\n\s*\r?\n/).map((part) =>
      `<p>${part.replace(/\r?\n/g, "<br>")}</p>`,
    );
    if (target) {
      const href = escapeHtml(target.href);
      paragraphs.push(`<p><a href="${href}">${href}</a></p>`);
    }
    if (references.length) {
      const items = references.map(({ label, url }) => `<li><a href="${escapeHtml(url)}">${escapeHtml(label)}</a></li>`);
      paragraphs.push(`<ul>${items.join("")}</ul>`);
    }
    return {
      url: new URL("wp-json/wp/v2/posts", destination.base),
      auth: { Authorization: `Basic ${Buffer.from(`${destination.username}:${destination.applicationPassword}`).toString("base64")}` },
      payload: {
        title: escapeHtml(title), status: "publish", content: paragraphs.join("\n"),
        slug: `cip-${createHash("sha256").update(itemId).digest("hex").slice(0, 20)}`,
      },
    };
  }
  const sections = [escapeMarkdownText(body)];
  if (target) sections.push(`<${target.href}>`);
  if (references.length) {
    sections.push(references.map(({ label, url }) => `- [${escapeMarkdownText(label)}](<${url}>)`).join("\n"));
  }
  return {
    url: new URL("posts.json", destination.base),
    auth: { "Api-Key": destination.apiKey, "Api-Username": destination.apiUsername },
    payload: {
      title, raw: sections.join("\n\n"),
      category: destination.categoryId, external_id: itemId,
    },
  };
}

async function readRemoteJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Empty publishing response.");
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(body + decoder.decode());
      bytes += value.byteLength;
      if (bytes > maxResponseBytes) {
        await reader.cancel();
        throw new Error("Publishing response is too large.");
      }
      body += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

function withoutFragment(url: URL) {
  const value = new URL(url);
  value.hash = "";
  return value.href;
}

function findBacklink(rendered: string | undefined, target: URL | null, base: URL): BacklinkResult {
  if (rendered === undefined || !target) return "unknown";
  const expected = withoutFragment(target);
  const html = rendered.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "");
  for (const [, attributes] of html.matchAll(/<a\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi)) {
    for (const [, name, doubleQuoted, singleQuoted, unquoted] of attributes.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+))/g)) {
      if (name.toLowerCase() !== "href") continue;
      const href = (doubleQuoted ?? singleQuoted ?? unquoted).replace(/&(?:amp|#0*38|#x0*26);/gi, "&");
      try {
        if (withoutFragment(new URL(href, base)) === expected) return "present";
      } catch {
        // Ignore malformed anchors.
      }
      break;
    }
  }
  return "absent";
}

type PublishInput = {
  projectId: string;
  channel: ContentChannel;
  title: string;
  body: string;
  targetUrl: string | null;
  itemId: string;
  sources?: readonly ContentSource[];
};

export async function publishApprovedContent(input: PublishInput, transport = network) {
  const { projectId, channel, targetUrl } = input;
  const destination = isAutomaticChannel(channel) && getDestination(getProjectConfig(projectId), channel);
  if (!destination) throw new PublishingError("rejected", "No authorized publishing destination is configured for this project.");
  const target = publishedTarget(targetUrl);
  const request = makePost(destination, input, target);
  try {
    await transport.assertSafeUrl(request.url.href);
  } catch {
    throw new PublishingError("rejected", "The configured publishing destination could not be reached safely.");
  }

  let result: unknown;
  try {
    const response = await transport.fetch(request.url, {
      method: "POST",
      headers: { ...request.auth, Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(request.payload),
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      const outcome = definitiveRejections.has(response.status) ? "rejected" : "unknown";
      throw new PublishingError(outcome, `Publishing endpoint returned HTTP ${response.status}.`);
    }
    result = await readRemoteJson(response);
  } catch (error) {
    if (error instanceof PublishingError) throw error;
    throw new PublishingError("unknown", "The publishing endpoint did not return a readable receipt.");
  }

  if (destination.channel === "wordpress") {
    const post = wordpressPost.safeParse(result).data;
    const url = post && webUrl(post.link);
    if (post?.status === "publish" && url && url.origin === destination.base.origin) {
      const rendered = post.content?.protected ? undefined : post.content?.rendered;
      return { externalId: String(post.id), url: url.href, backlink: findBacklink(rendered, target, url) };
    }
  } else {
    const post = discoursePost.safeParse(result).data;
    if (post) {
      const url = new URL(`t/${post.topic_id}`, destination.base);
      return { externalId: String(post.id), url: url.href, backlink: findBacklink(post.cooked, target, url) };
    }
  }
  throw new PublishingError("unknown", "The publishing endpoint did not confirm a public post.");
}

export async function verifyPublishedContent(
  { projectId, channel, externalId, targetUrl, publicationUrl }: Pick<PublishInput, "projectId" | "channel" | "targetUrl"> & {
    externalId: string;
    publicationUrl?: string | null;
  },
  transport = network,
): Promise<BacklinkResult> {
  const destination = isAutomaticChannel(channel) && getDestination(getProjectConfig(projectId), channel);
  if (!destination || !/^[1-9]\d{0,15}$/.test(externalId) || !targetUrl) return "unknown";
  const target = webUrl(targetUrl);
  if (!target) return "unknown";
  const expected = publicationUrl ? webUrl(publicationUrl) : null;
  if (publicationUrl && expected?.origin !== destination.base.origin) return "unknown";
  const path = channel === "wordpress" ? `wp-json/wp/v2/posts/${externalId}` : `posts/${externalId}.json`;
  const url = new URL(path, destination.base);
  try {
    await transport.assertSafeUrl(url.href);
    const response = await transport.fetch(url, {
      headers: { Accept: "application/json" },
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      return "unknown";
    }
    const json = await readRemoteJson(response);
    if (channel === "wordpress") {
      const post = wordpressPost.safeParse(json).data;
      const publicUrl = post && webUrl(post.link);
      if (post?.status !== "publish" || post.content?.protected || !publicUrl || publicUrl.origin !== url.origin) return "unknown";
      if (String(post.id) !== externalId) return "unknown";
      if (expected && withoutFragment(publicUrl) !== withoutFragment(expected)) return "unknown";
      return findBacklink(post.content?.rendered, target, publicUrl);
    }
    const post = discoursePublicPost.safeParse(json).data;
    if (!post || String(post.id) !== externalId) return "unknown";
    const publicUrl = post.topic_id ? new URL(`t/${post.topic_id}`, destination.base) : null;
    if (expected && (!publicUrl || withoutFragment(publicUrl) !== withoutFragment(expected))) return "unknown";
    return findBacklink(post.cooked, target, publicUrl ?? destination.base);
  } catch {
    return "unknown";
  }
}
