"use client";

import { useState, type ReactNode } from "react";

export function SiteMenu({ label, closeLabel, text, children }: {
  label: string;
  closeLabel: string;
  text: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="site-dock-disclosure"
      onToggle={(event) => setOpen(event.currentTarget.open)}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("a")) event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && event.currentTarget.open) {
          event.preventDefault();
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary")?.focus();
        }
      }}
    >
      <summary aria-label={open ? closeLabel : label}>{text}<i aria-hidden="true" /></summary>
      {children}
    </details>
  );
}
