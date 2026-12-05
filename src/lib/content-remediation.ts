export const contentChannels = ["wordpress", "discourse", "reddit", "forum", "wikipedia"] as const;
export type ContentChannel = typeof contentChannels[number];
export type ContentStatus = "draft" | "rejected" | "manual_review" | "publishing" | "published" | "publish_failed" | "publish_unknown" | "recorded";

export type ContentSource = { label: string; url: string };

export type ContentGap = {
  id: string;
  title: string;
  question: string;
  priority: "P0" | "P1" | "P2";
  reason: string;
  runId: string | null;
  missingEvidence: string[];
  suggestedProbeQueries: string[];
  pageUrl?: string;
};

export type ContentItem = {
  id: string;
  gapId: string;
  channel: ContentChannel;
  title: string;
  body: string;
  targetUrl: string | null;
  sources: ContentSource[];
  followUpQueries: string[];
  sourceRunId: string | null;
  status: ContentStatus;
  backlink: "present" | "absent" | "unknown";
  publicationUrl: string | null;
  version: number;
  updatedAt: string;
};

export type ContentRemediationView = {
  gaps: ContentGap[];
  items: ContentItem[];
  channels: { wordpress: boolean; discourse: boolean };
};
