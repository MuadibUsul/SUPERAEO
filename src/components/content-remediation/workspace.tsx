"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent, type ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Locale } from "@/i18n/config";
import { contentChannels, type ContentChannel, type ContentGap, type ContentItem } from "@/lib/content-remediation";
import { contentCopy } from "./copy";

type Channels = { wordpress: boolean; discourse: boolean };
type Copy = (typeof contentCopy)[Locale];
type ItemAction =
  | { action: "save"; title: string; body: string }
  | { action: "approve" | "reject" | "retry" | "verify" }
  | { action: "record"; publicationUrl: string };
type WorkspaceProps = {
  locale: Locale;
  projectId: string;
  canWrite: boolean;
  targetUrl: string;
  gaps: ContentGap[];
  items: ContentItem[];
  channels: Channels;
};

const pickerClass = "h-10 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/35";
const linkClass = "font-medium text-primary underline underline-offset-4";

function configured(channel: ContentChannel, channels: Channels) {
  if (channel === "wordpress" || channel === "discourse") return channels[channel];
  return undefined;
}

function externalUrl(value: string | null) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) return url.href;
  } catch {
    // Do not turn invalid stored values into clickable links.
  }
  return undefined;
}

function useContentMutation(projectId: string, copy: Copy) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [notice, setNotice] = useState<{ error: boolean; message: string }>();

  function submit(payload: object) {
    setNotice(undefined);
    startTransition(async () => {
      try {
        const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/content`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const result = await response.json().catch(() => null);
        if (!response.ok) {
          const message = typeof result?.error === "string" ? result.error : copy.error;
          setNotice({ error: true, message });
          if (response.status === 409) router.refresh();
          return;
        }
        setNotice({ error: false, message: copy.saved });
        router.refresh();
      } catch {
        setNotice({ error: true, message: copy.error });
      }
    });
  }

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice({ error: false, message: copy.copied });
    } catch {
      setNotice({ error: true, message: copy.clipboardError });
    }
  }

  return { busy, notice, submit, copyText };
}

function Notice({ busy, message, copy }: {
  busy: boolean;
  message?: { error: boolean; message: string };
  copy: Copy;
}) {
  if (busy) return <p role="status" className="text-sm text-muted-foreground">{copy.working}</p>;
  if (!message) return null;
  return <p role={message.error ? "alert" : "status"} className={message.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{message.message}</p>;
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{children}</div>;
}

function Compose({ gaps, initialUrl, projectId, locale, channels, copy }: {
  gaps: ContentGap[];
  initialUrl: string;
  projectId: string;
  locale: Locale;
  channels: Channels;
  copy: Copy;
}) {
  const id = useId();
  const [gapId, setGap] = useState(gaps[0].id);
  const [channel, setChannel] = useState<ContentChannel>(!channels.wordpress && channels.discourse ? "discourse" : "wordpress");
  const gap = gaps.find((option) => option.id === gapId) ?? gaps[0];
  const sourcePage = externalUrl(gap.pageUrl ?? null);
  const request = useContentMutation(projectId, copy);

  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = new FormData(event.currentTarget).get("targetUrl")?.toString().trim();
    request.submit({ action: "generate", gapId: gap.id, channel, locale, ...(url && { targetUrl: url }) });
  }

  return (
    <form className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" onSubmit={generate}>
      <div className="space-y-4">
        <Field id={`${id}-gap`} label={copy.gap}>
          <select id={`${id}-gap`} className={pickerClass} value={gap.id} onChange={(event) => setGap(event.target.value)}>
            {gaps.map((option) => <option key={option.id} value={option.id}>{option.priority} · {option.title}</option>)}
          </select>
        </Field>
        <Field id={`${id}-channel`} label={copy.channel}>
          <select id={`${id}-channel`} className={pickerClass} value={channel} onChange={(event) => setChannel(event.target.value as ContentChannel)}>
            {contentChannels.map((option) => <option key={option} value={option}>{copy.channels[option].name}</option>)}
          </select>
        </Field>
        <p className="text-sm text-muted-foreground">{configured(channel, channels) === false ? copy.configuration : copy.channels[channel].hint}</p>
        {channel !== "wikipedia" ? (
          <Field id={`${id}-url`} label={copy.targetUrl}>
            <Input key={gap.id} id={`${id}-url`} name="targetUrl" type="url" defaultValue={sourcePage ?? initialUrl} inputMode="url" maxLength={2048} />
          </Field>
        ) : null}
        <Button type="submit" disabled={request.busy}>{channel === "wikipedia" ? copy.createPacket : copy.create}</Button>
        <Notice busy={request.busy} message={request.notice} copy={copy} />
      </div>
      <aside className="panel-inset min-w-0 space-y-3 bg-muted/30 p-4">
        <Badge variant={gap.priority === "P0" ? "default" : "outline"}>{gap.priority}</Badge>
        <h3 className="font-medium wrap-anywhere">{gap.title}</h3>
        {gap.question && gap.question !== gap.title ? <p className="text-sm wrap-anywhere">{copy.question} · {gap.question}</p> : null}
        <p className="text-sm leading-6 wrap-anywhere text-muted-foreground">{gap.reason}</p>
        {sourcePage ? <a href={sourcePage} target="_blank" rel="noreferrer" className={linkClass}>{copy.sourcePage}</a> : null}
        {gap.missingEvidence.length ? (
          <div className="space-y-1">
            <p className="text-sm font-medium">{copy.missing}</p>
            <ul className="list-disc space-y-1 ps-5 text-sm wrap-anywhere text-muted-foreground">
              {gap.missingEvidence.map((entry, index) => <li key={index}>{entry}</li>)}
            </ul>
          </div>
        ) : null}
      </aside>
    </form>
  );
}

function DraftDecision({ item, copy, busy, publishes, submit }: {
  item: ContentItem;
  copy: Copy;
  busy: boolean;
  publishes: boolean;
  submit: (action: ItemAction) => void;
}) {
  const id = useId();
  const [title, setTitle] = useState(item.title);
  const [body, setBody] = useState(item.body);
  const dirty = title !== item.title || body !== item.body;
  const ready = Boolean(title.trim() && body.trim());
  const approval = item.channel === "wikipedia" ? copy.approvePacket : publishes ? copy.approvePublish : copy.approve;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit({ action: "save", title: title.trim(), body: body.trim() });
  }

  return (
    <div className="space-y-3">
      {item.channel === "wikipedia" ? <p className="text-sm whitespace-pre-wrap wrap-anywhere">{item.body}</p> : (
        <form onSubmit={save} className="space-y-3">
          <Field id={`${id}-title`} label={copy.documentTitle}>
            <Input id={`${id}-title`} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} required />
          </Field>
          <Field id={`${id}-body`} label={copy.body}>
            <Textarea id={`${id}-body`} className="min-h-40" value={body} onChange={(event) => setBody(event.target.value)} maxLength={16_000} required />
          </Field>
          <Button type="submit" variant="outline" disabled={busy || !dirty || !ready}>{copy.edit}</Button>
        </form>
      )}
      {publishes ? <p className="text-sm text-muted-foreground">{copy.publishNotice}</p> : null}
      {dirty ? <p className="text-sm text-muted-foreground">{copy.pendingEdits}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={busy || dirty || !ready} onClick={() => submit({ action: "approve" })}>{approval}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => submit({ action: "reject" })}>{copy.reject}</Button>
      </div>
    </div>
  );
}

function ArticleItem({ item, copy, projectId, projectHref, publishes, canWrite, first }: {
  item: ContentItem;
  copy: Copy;
  projectId: string;
  projectHref: string;
  publishes: boolean;
  canWrite: boolean;
  first: boolean;
}) {
  const id = useId();
  const request = useContentMutation(projectId, copy);
  const editing = item.status === "draft" && canWrite;
  const canRecord = canWrite && (item.status === "manual_review" || item.status === "publish_unknown");
  const verifying = canWrite && publishes && item.status === "published" && Boolean(item.targetUrl && item.publicationUrl);
  const publicationUrl = externalUrl(item.publicationUrl);
  const targetUrl = externalUrl(item.targetUrl);
  const published = item.status === "published" || item.status === "recorded";
  const showResult = targetUrl && (item.status === "published" || item.status === "recorded");
  const runsHref = `${projectHref}/runs${published ? `?contentItem=${encodeURIComponent(item.id)}` : ""}`;

  function submit(action: ItemAction) {
    request.submit({ id: item.id, version: item.version, ...action });
  }

  function record(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = new FormData(event.currentTarget).get("publicationUrl")?.toString().trim();
    if (url) submit({ action: "record", publicationUrl: url });
  }

  function copyForPublication() {
    const content = [item.title, item.body];
    if (item.channel !== "wikipedia") {
      const seen = new Set<string>();
      if (targetUrl) seen.add(targetUrl);
      const sources: string[] = [];
      for (const { label, url } of item.sources) {
        const href = externalUrl(url);
        if (!href || seen.has(href) || item.body.includes(href)) continue;
        seen.add(href);
        const name = label.replace(/\s+/g, " ").trim();
        sources.push(name ? `- ${name} — ${href}` : `- ${href}`);
      }
      if (sources.length) content.push(`${copy.evidence}\n${sources.join("\n")}`);
      if (targetUrl) {
        if (item.channel === "reddit" || item.channel === "forum") content.push(copy.communityDisclosure);
        if (!item.body.includes(targetUrl)) content.push(`${copy.projectLink}\n${targetUrl}`);
      }
    }
    void request.copyText(content.join("\n\n"));
  }

  return (
    <details open={first} className="min-w-0 rounded-xl border border-border bg-background/45">
      <summary className="cursor-pointer rounded-xl px-4 py-3 focus-visible:outline-2 focus-visible:outline-ring">
        <span className="ms-1 font-medium wrap-anywhere">{item.title}</span>
        <span className="ms-2 inline-flex flex-wrap gap-1.5 align-middle">
          <Badge variant="outline">{copy.channels[item.channel].name}</Badge>
          <Badge variant={item.status === "published" ? "default" : "secondary"}>{copy.statuses[item.status]}</Badge>
        </span>
      </summary>
      <div className="space-y-4 border-t border-border p-4">
        {editing ? (
          <DraftDecision key={item.version} item={item} copy={copy} busy={request.busy} publishes={publishes} submit={submit} />
        ) : (
          <p className="rounded-lg border border-border bg-background px-3 py-2.5 text-sm leading-6 whitespace-pre-wrap wrap-anywhere">{item.body}</p>
        )}
        {item.sources.length ? (
          <div className="space-y-1">
            <h3 className="font-medium">{copy.evidence}</h3>
            <ul className="list-disc space-y-1 ps-5">
              {item.sources.map(({ url, label }, index) => {
                const href = externalUrl(url);
                return <li key={index} className="wrap-anywhere">{href ? <a href={href} target="_blank" rel="noreferrer" className={linkClass}>{label}</a> : label}</li>;
              })}
            </ul>
          </div>
        ) : null}
        {item.followUpQueries.length ? (
          <div className="space-y-1">
            <h3 className="font-medium">{copy.followUp}</h3>
            <ul className="list-disc space-y-1 ps-5 text-sm wrap-anywhere text-muted-foreground">
              {item.followUpQueries.map((query, index) => <li key={index}>{query}</li>)}
            </ul>
          </div>
        ) : null}
        {targetUrl ? (
          <div className="space-y-1">
            <h3 className="font-medium">{copy.projectLink}</h3>
            <a href={targetUrl} target="_blank" rel="noreferrer" className={`${linkClass} break-all`}>{targetUrl}</a>
          </div>
        ) : null}
        {item.sourceRunId || published ? (
          <Link className={linkClass} href={runsHref}>{copy.retest}</Link>
        ) : null}
        {item.status === "publish_failed" ? (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">{copy.failed}</p>
            {canWrite && publishes ? <Button type="button" variant="outline" disabled={request.busy} onClick={() => submit({ action: "retry" })}>{copy.retry}</Button> : null}
          </div>
        ) : null}
        {canRecord ? (
          <form className="space-y-3" onSubmit={record}>
            <p className="text-sm text-muted-foreground">{item.status === "publish_unknown" ? copy.unknown : copy.verifyWaiting}</p>
            <Field id={`${id}-published`} label={copy.recordUrl}>
              <Input id={`${id}-published`} name="publicationUrl" placeholder="https://" type="url" inputMode="url" maxLength={2048} required />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={request.busy}>{copy.record}</Button>
              <Button type="button" variant="outline" disabled={request.busy} onClick={copyForPublication}>
                {item.channel === "wikipedia" ? copy.copyWorksheet : copy.copy}
              </Button>
            </div>
          </form>
        ) : null}
        {publicationUrl ? <div><a href={publicationUrl} target="_blank" rel="noreferrer" className={linkClass}>{copy.published}</a></div> : null}
        {showResult ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{copy.result}</span>
            <Badge variant={item.backlink === "present" ? "default" : "outline"}>
              {item.status === "recorded" ? copy.manualVerification : copy.backlinks[item.backlink]}
            </Badge>
            {verifying ? <Button type="button" size="sm" variant="outline" disabled={request.busy} onClick={() => submit({ action: "verify" })}>{copy.verify}</Button> : null}
          </div>
        ) : null}
        <Notice busy={request.busy} message={request.notice} copy={copy} />
      </div>
    </details>
  );
}

export function ContentWorkspace({ locale, projectId, canWrite, targetUrl, gaps, items, channels }: WorkspaceProps) {
  const copy = contentCopy[locale];
  const projectHref = `/${locale}/app/projects/${projectId}`;

  return (
    <div className="grid min-w-0 gap-6">
      <Card>
        <CardHeader>
          <h2 className="text-base font-semibold">{copy.compose}</h2>
          {!canWrite ? <CardDescription>{copy.readonly}</CardDescription> : null}
        </CardHeader>
        {canWrite ? (
          <CardContent>
            {gaps.length ? (
              <Compose gaps={gaps} initialUrl={targetUrl} projectId={projectId} locale={locale} channels={channels} copy={copy} />
            ) : (
              <div className="space-y-3 text-sm">
                <p className="text-muted-foreground">{copy.noGaps}</p>
                <Link className={linkClass} href={`${projectHref}/opportunities`}>{copy.opportunities}</Link>
              </div>
            )}
          </CardContent>
        ) : null}
      </Card>
      <Card>
        <CardHeader><h2 className="text-base font-semibold">{copy.queue}</h2></CardHeader>
        <CardContent className="space-y-3">
          {items.length ? items.map((item, index) => (
            <ArticleItem key={item.id} item={item} copy={copy} projectId={projectId} projectHref={projectHref} publishes={configured(item.channel, channels) === true} canWrite={canWrite} first={index === 0} />
          )) : <p className="text-sm text-muted-foreground">{copy.empty}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
