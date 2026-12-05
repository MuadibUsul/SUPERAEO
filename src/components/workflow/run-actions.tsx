"use client";

import { Loader2, Play, Plus } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { reloadCurrentPage } from "@/lib/client/reload";
import type { prepareContentRetest } from "@/server/content-remediation/retest";

export function CreateRunButton({
  projectId,
  disabled,
  disabledReason,
  preset,
}: {
  projectId: string;
  disabled?: boolean;
  disabledReason?: string | null;
  preset?: { label: string; request: NonNullable<Awaited<ReturnType<typeof prepareContentRetest>>>["request"] };
}) {
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  async function createRun() {
    setError(null);
    setIsLoading(true);
    try {
      const response = await fetch(`/api/projects/${projectId}/runs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(preset?.request ?? { runType: "baseline", sampleCountPerQuery: 1 }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error ?? "Run could not be created.");
      if (preset) {
        const url = new URL(location.href);
        url.searchParams.delete("contentItem");
        location.assign(url.href);
        return;
      }
      reloadCurrentPage();
    } catch (cause) {
      setIsLoading(false);
      setError(cause instanceof Error ? cause.message : "Run could not be created.");
    }
  }

  return (
    <div className="space-y-2">
      <Button onClick={createRun} disabled={isLoading || disabled}>
        <span className="relative flex h-4 w-4 items-center justify-center">
          <Plus
            className={`absolute h-4 w-4 transition-opacity ${isLoading ? "opacity-0" : "opacity-100"}`}
          />
          <Loader2
            className={`absolute h-4 w-4 transition-opacity ${isLoading ? "animate-spin opacity-100" : "opacity-0"}`}
          />
        </span>
        <span>{preset?.label ?? "Create baseline run"}</span>
      </Button>
      {disabled && disabledReason ? (
        <p className="text-sm text-muted-foreground">{disabledReason}</p>
      ) : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}

export function ExecuteRunButton({
  runId,
  disabled,
  disabledReason,
}: {
  runId: string;
  disabled?: boolean;
  disabledReason?: string | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  async function executeRun() {
    setError(null);
    setIsLoading(true);
    const response = await fetch(`/api/runs/${runId}/execute`, { method: "POST" });
    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      setIsLoading(false);
      setError(payload?.error ?? "Run execution failed.");
      return;
    }

    reloadCurrentPage();
  }

  return (
    <div className="space-y-2">
      <Button onClick={executeRun} disabled={isLoading || disabled} variant="secondary">
        <span className="relative flex h-4 w-4 items-center justify-center">
          <Play
            className={`absolute h-4 w-4 transition-opacity ${isLoading ? "opacity-0" : "opacity-100"}`}
          />
          <Loader2
            className={`absolute h-4 w-4 transition-opacity ${isLoading ? "animate-spin opacity-100" : "opacity-0"}`}
          />
        </span>
        <span>Execute</span>
      </Button>
      {disabled && disabledReason ? (
        <p className="text-sm text-muted-foreground">{disabledReason}</p>
      ) : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}
