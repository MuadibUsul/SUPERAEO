"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Locale } from "@/i18n/config";
import { OdometerText } from "./motion-primitives";

const fabItems = {
  "zh-CN": {
    label: "研究导览",
    close: "收起导览",
    title: "Answerprint 研究导航",
    links: [
      { href: "#how-it-works", code: "01", name: "研究流程与基线" },
      { href: "#research-features", code: "02", name: "核心研究能力" },
      { href: "#research-workbench", code: "03", name: "工作台演示 IDE" },
      { href: "#research-evidence", code: "04", name: "词图与证据样本" },
      { href: "#research-pricing", code: "05", name: "方案与研究额度" },
      { href: "#research-faq", code: "06", name: "开始前常见问题" },
    ],
    cta: "立即开始免费审计 →",
  },
  en: {
    label: "Learn more",
    close: "Close guide",
    title: "Answerprint Guide",
    links: [
      { href: "#how-it-works", code: "01", name: "Research process" },
      { href: "#research-features", code: "02", name: "Capabilities" },
      { href: "#research-workbench", code: "03", name: "Workspace IDE" },
      { href: "#research-evidence", code: "04", name: "Term map & proof" },
      { href: "#research-pricing", code: "05", name: "Plans & limits" },
      { href: "#research-faq", code: "06", name: "Before you begin" },
    ],
    cta: "Start a free audit →",
  },
} as const;

/**
 * Ticket-notched bottom-right floating action menu matching contentarchitecture.dev.
 * Expands into a quick-navigation drawer and auto-hides when the IDE workbench is active.
 */
export function ReferenceGuideFab({ locale }: { locale: Locale }) {
  const copy = fabItems[locale];
  const [open, setOpen] = useState(false);
  const [hiddenByIde, setHiddenByIde] = useState(false);

  useEffect(() => {
    const ide = document.getElementById("research-workbench");
    if (!ide) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const isInView = (entries[0]?.intersectionRatio ?? 0) > 0.55;
        setHiddenByIde(isInView);
        if (isInView) setOpen(false);
      },
      { threshold: [0, 0.55, 0.8] },
    );
    observer.observe(ide);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <div
      className="reference-guide-wrap"
      data-open={open || undefined}
      data-hidden={hiddenByIde || undefined}
    >
      {open && (
        <aside className="reference-guide-drawer" aria-label={copy.title}>
          <div className="reference-guide-drawer-head">
            <span>{copy.title}</span>
            <span className="reference-guide-dot" aria-hidden="true" />
          </div>
          <nav>
            <ul>
              {copy.links.map((item) => (
                <li key={item.href}>
                  <a href={item.href} onClick={() => setOpen(false)}>
                    <span className="reference-guide-code">{item.code}</span>
                    <span>{item.name}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <Link
            href={`/${locale}/start`}
            prefetch={false}
            className="reference-guide-cta"
            onClick={() => setOpen(false)}
          >
            {copy.cta}
          </Link>
        </aside>
      )}
      <button
        type="button"
        className="reference-guide"
        aria-expanded={open}
        aria-label={open ? copy.close : copy.label}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="reference-guide-pill">
          <OdometerText text={open ? copy.close : copy.label} />
        </span>
        <i className="reference-guide-icon" aria-hidden="true">
          <span className="reference-guide-plus" />
        </i>
      </button>
    </div>
  );
}
