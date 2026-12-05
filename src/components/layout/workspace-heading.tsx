import type { ReactNode } from "react";

export function WorkspaceHeading({
  title,
  eyebrow,
  description,
  action,
}: {
  title: string;
  eyebrow?: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-5 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between sm:pb-7">
      <div className="min-w-0">
        {eyebrow ? <p className="mb-3 font-mono text-xs wrap-anywhere text-muted-foreground">{eyebrow}</p> : null}
        <h1 className="text-[clamp(1.85rem,4vw,3rem)] font-semibold leading-[1.1] tracking-[-0.045em] wrap-anywhere">{title}</h1>
        {description ? <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}
