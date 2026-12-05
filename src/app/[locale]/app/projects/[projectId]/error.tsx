"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect } from "react";
import { ArrowLeft, RefreshCw } from "lucide-react";

import { WorkspaceHeading } from "@/components/layout/workspace-heading";
import { Button } from "@/components/ui/button";
import { normalizeLocale } from "@/i18n/config";

/**
 * Project-scoped boundary: workspace pages render inside the project shell, so
 * a failure here offers a way back to the project list instead of a dead end.
 */
export default function ProjectError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  const { locale: rawLocale } = useParams<{ locale: string }>();
  const locale = normalizeLocale(rawLocale);
  const zh = locale === "zh-CN";

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <section className="max-w-2xl space-y-5">
      <WorkspaceHeading
        title={zh ? "暂时无法加载项目页面" : "Could not load this project page"}
        description={zh ? "你可以重试当前页面，或返回项目列表。" : "Retry the page or return to your project list."}
      />
      {error.digest ? <p className="font-mono text-xs text-muted-foreground">{zh ? "错误编号" : "Error reference"} {error.digest}</p> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="button" onClick={() => unstable_retry()}>
          <RefreshCw aria-hidden />{zh ? "重试" : "Retry"}
        </Button>
        <Button asChild variant="outline">
          <Link href={`/${locale}/app/projects`}><ArrowLeft aria-hidden />{zh ? "返回项目列表" : "Back to projects"}</Link>
        </Button>
      </div>
    </section>
  );
}
