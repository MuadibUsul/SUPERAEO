"use client";

import Link from "next/link";
import { useEffect } from "react";
import { RefreshCw, TriangleAlert } from "lucide-react";

/**
 * Project-scoped boundary: workspace pages render inside the project shell, so
 * a failure here offers a way back to the project list instead of a dead end.
 */
export default function ProjectError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-[50vh] flex-col justify-center">
      <div className="inline-flex w-fit items-center gap-2 rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger">
        <TriangleAlert className="h-4 w-4" />
        Page error
      </div>
      <h1 className="mt-6 max-w-2xl text-2xl font-semibold tracking-normal md:text-3xl">
        项目页面暂时没有完成这次渲染。
      </h1>
      <p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground">
        你可以重试当前页面，或返回项目列表。后台 Trace 会保留这次错误的诊断线索。
      </p>
      {error.digest ? <p className="mt-3 font-mono text-xs text-faint">Digest: {error.digest}</p> : null}
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
        >
          <RefreshCw className="h-4 w-4" />
          重试
        </button>
        <Link
          href=".."
          className="inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium transition hover:bg-muted"
        >
          返回项目列表
        </Link>
      </div>
    </div>
  );
}
