import { isIP } from "node:net";

import type { ContentChannel, ContentStatus } from "@/lib/content-remediation";

export type ContentMutation = "save" | "approve" | "reject" | "retry" | "verify" | "record";

export function nextContentStatus(status: ContentStatus, action: ContentMutation, automatic: boolean): ContentStatus | undefined {
  if (status === "draft") {
    if (action === "save") return "draft";
    if (action === "reject") return "rejected";
    if (action === "approve") return automatic ? "publishing" : "manual_review";
  }
  if (status === "publish_failed" && action === "retry" && automatic) return "publishing";
  if (status === "published" && action === "verify" && automatic) return "published";
  if ((status === "manual_review" || status === "publish_unknown") && action === "record") return "recorded";
}

function httpsPage(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname;
    if (
      url.protocol === "https:" && !url.username && !url.password && !url.port &&
      host.includes(".") && !host.endsWith(".") && !host.startsWith("[") && !isIP(host) &&
      !/\.(?:localhost|local|internal|invalid|test)$/.test(host)
    ) return url;
  } catch {
    return undefined;
  }
}

export function projectTargetUrl(domain: string, value: string) {
  const target = httpsPage(value);
  const site = httpsPage(domain.includes("://") ? domain.replace(/^http:/i, "https:") : `https://${domain}`);
  if (!target || !site) return undefined;
  const root = site.hostname.replace(/^www\./, "");
  if (target.hostname !== root && !target.hostname.endsWith(`.${root}`)) return undefined;
  target.hash = "";
  return target.href;
}

export function publicationReceipt(channel: ContentChannel, value: string) {
  const url = httpsPage(value);
  if (!url) return undefined;
  if (channel === "reddit" && (!(url.hostname === "reddit.com" || url.hostname.endsWith(".reddit.com")) || !/\/(?:comments)\/[a-z0-9]+(?:\/|$)/i.test(url.pathname))) return undefined;
  if (channel === "wikipedia" && (!(url.hostname === "wikipedia.org" || url.hostname.endsWith(".wikipedia.org")) || !/^\/wiki\/.+/.test(url.pathname))) return undefined;
  return url.href;
}
