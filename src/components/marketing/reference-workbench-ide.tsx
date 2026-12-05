"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Locale } from "@/i18n/config";
import styles from "./reference-research-sections.module.css";

interface WorkspaceFile {
  key: string;
  name: string;
  folder: "research" | "evidence";
  lines: readonly string[];
}

const terminalCommands = {
  "zh-CN": [
    {
      cmd: "answerprint sample --models=4",
      output: "✓ 已固定 12 个提问与观察参数 · 采集 48 条原始回答 (sha256:8f2c…e91a)",
    },
    {
      cmd: "answerprint map --clusters",
      output: "✓ 语义分组完成: 常见关联(14) · 应用场景(11) · 风险(6) · 竞品(9)",
    },
    {
      cmd: "answerprint verify --manifest",
      output: "✓ Ed25519 签名有效 · 脱敏范围合规 · 报告状态: ACTIVE",
    },
  ],
  en: [
    {
      cmd: "answerprint sample --models=4",
      output: "✓ Locked 12 questions & settings · collected 48 raw answers (sha256:8f2c…e91a)",
    },
    {
      cmd: "answerprint map --clusters",
      output: "✓ Grouped terms: Associations(14) · Use cases(11) · Risks(6) · Competitors(9)",
    },
    {
      cmd: "answerprint verify --manifest",
      output: "✓ Ed25519 signature valid · redacted scope verified · status: ACTIVE",
    },
  ],
} as const;

function highlightLine(line: string) {
  if (!line.trim()) return <code>&nbsp;</code>;
  if (line.startsWith("#")) {
    return <code className={styles.shClass}>{line}</code>;
  }
  if (line.startsWith("-")) {
    return <code className={styles.shComment}>{line}</code>;
  }
  const eqIdx = line.indexOf(" = ");
  if (eqIdx > 0) {
    return (
      <code>
        <span className={styles.shEntity}>{line.slice(0, eqIdx)}</span>
        <span className={styles.shPunct}> = </span>
        <span className={styles.shIdentifier}>{line.slice(eqIdx + 3)}</span>
      </code>
    );
  }
  return <code className={styles.shIdentifier}>{line}</code>;
}

/**
 * Interactive Research Workbench IDE with scroll-driven scale-to-bleed container,
 * 4px checkerboard outer bezel, syntax-highlighted viewer, and interactive terminal.
 */
export function ReferenceWorkbenchIde({
  locale,
  heading,
  tabs,
  filesLabel,
  terminalLabel,
  startLabel,
  protocolLabel,
  foot,
  files,
}: {
  locale: Locale;
  heading: string;
  tabs: string[];
  filesLabel: string;
  terminalLabel: string;
  startLabel: string;
  protocolLabel: string;
  foot: string[];
  files: WorkspaceFile[];
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [activeKey, setActiveKey] = useState(files[0]?.key ?? "readme");
  const [cmdHistory, setCmdHistory] = useState<Array<{ cmd: string; output: string }>>([]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let rafId = 0;

    const update = () => {
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight;
      // Direct GPU scale3d update — zero React reconciliation on scroll
      const dist = Math.max(0, rect.top - vh * 0.14);
      const t = Math.min(1, Math.max(0, 1 - dist / (vh * 0.65)));
      const nextScale = 0.89 + t * 0.11;
      el.style.transform = `scale3d(${nextScale.toFixed(4)}, ${nextScale.toFixed(4)}, 1)`;
    };

    const onScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const activeFile = files.find((f) => f.key === activeKey) ?? files[0];
  const presets = terminalCommands[locale];

  return (
    <div ref={wrapRef} className={styles.editorScaleWrap}>
      <div id="research-workbench" className={styles.editor} role="region" aria-label={heading}>
        <div className={styles.editorFrame}>
          <div className={styles.editorHeader}>
            <div className={styles.editorTabs} role="tablist" aria-label={heading}>
              <button
                type="button"
                role="tab"
                aria-selected={activeFile.folder === "research"}
                className={styles.editorTabBtn}
                data-active={activeFile.folder === "research" || undefined}
                onClick={() => setActiveKey("readme")}
              >
                {tabs[0]}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeFile.folder === "evidence"}
                className={styles.editorTabBtn}
                data-active={activeFile.folder === "evidence" || undefined}
                onClick={() => setActiveKey("trace")}
              >
                {tabs[1]}
              </button>
            </div>
            <span className={styles.editorTitle}>{heading}</span>
            <Link
              href={`/${locale}/methodology`}
              prefetch={false}
              className={styles.editorLaunch}
              aria-label={protocolLabel}
            >
              <span aria-hidden="true">↗ </span>
              {locale === "zh-CN" ? "协议" : "Protocol"}
            </Link>
          </div>

          <div className={styles.editorBody}>
            <div className={styles.fileTree} role="group" aria-label={filesLabel}>
              {(["research", "evidence"] as const).map((group, index) => (
                <div key={group}>
                  <h3>
                    <span aria-hidden="true">⌄</span>
                    {tabs[index]}
                  </h3>
                  {files
                    .filter((file) => file.folder === group)
                    .map((file) => (
                      <button
                        key={file.key}
                        type="button"
                        className={styles.fileTreeBtn}
                        data-active={file.key === activeKey || undefined}
                        onClick={() => setActiveKey(file.key)}
                      >
                        <span aria-hidden="true">›</span>
                        {file.name}
                      </button>
                    ))}
                </div>
              ))}
            </div>

            <div className={styles.editorRight}>
              <div className={styles.editorFileVisible} key={activeFile.key}>
                <h3>{activeFile.name}</h3>
                <ol aria-label={activeFile.name}>
                  {activeFile.lines.map((line, index) => (
                    <li key={index}>
                      <span aria-hidden="true">{index + 1}</span>
                      {highlightLine(line)}
                    </li>
                  ))}
                </ol>
              </div>

              <div className={styles.terminal}>
                <div className={styles.terminalBar}>
                  <h3>{terminalLabel}</h3>
                  <div className={styles.terminalPresets}>
                    {presets.map((preset) => (
                      <button
                        key={preset.cmd}
                        type="button"
                        className={styles.terminalChip}
                        onClick={() =>
                          setCmdHistory((prev) => [...prev.slice(-2), preset])
                        }
                      >
                        $ {preset.cmd}
                      </button>
                    ))}
                  </div>
                </div>
                <div className={styles.terminalLog}>
                  {cmdHistory.map((entry, idx) => (
                    <div key={`${entry.cmd}-${idx}`} className={styles.terminalEntry}>
                      <p>
                        <span className={styles.terminalPrompt}>~/answerprint/research &gt;</span>{" "}
                        {entry.cmd}
                      </p>
                      <p className={styles.terminalOut}>{entry.output}</p>
                    </div>
                  ))}
                  <p>
                    <span className={styles.terminalPrompt}>~/answerprint/research &gt;</span>{" "}
                    <Link href={`/${locale}/start`} prefetch={false}>
                      {startLabel}
                    </Link>
                    <span className="ca-cursor" aria-hidden="true" />
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className={styles.editorStatus}>
            <span>
              ⎇ answerprint.dev &nbsp; | &nbsp; <i />
              {foot[0]}
            </span>
            <span>{foot[1]}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
