"use client";

import { useEffect, useRef, useState } from "react";
import { RevealLine, RollingNumber } from "./motion-primitives";
import styles from "./reference-research-sections.module.css";

/**
 * Zero-jank scroll-driven Ledger & Thermal Receipt Printer matching contentarchitecture.dev:
 * - Updates print-head transform directly via ref (GPU translate3d, zero React setState on scroll)
 * - Only updates activeIndex state when the integer row changes (max 12 times total)
 * - Inverts the active row (#232323 bg, #fff ink) and reveals rows as the print-head descends
 */
export function ReferenceLedgerInteractive({
  title,
  body,
  countLabel,
  note,
  header,
  end,
  phases,
  rows,
}: {
  title: string[];
  body: string;
  countLabel: string;
  note: string;
  header: string[];
  end: string[];
  phases: string[];
  rows: string[][];
}) {
  const receiptRef = useRef<HTMLDivElement>(null);
  const scannerRef = useRef<HTMLDivElement>(null);
  const carriageRef = useRef<HTMLSpanElement>(null);
  const activeIdxRef = useRef(0);
  const totalItems = rows.reduce((sum, group) => sum + group.length, 0);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    let rafId = 0;

    const update = () => {
      const receipt = receiptRef.current;
      if (!receipt) return;
      const rect = receipt.getBoundingClientRect();
      const vh = window.innerHeight;
      const start = vh * 0.72;
      const endPos = vh * 0.28 - rect.height;
      const raw = (start - rect.top) / Math.max(1, start - endPos);
      const progress = Math.min(1, Math.max(0, raw));

      // Direct GPU transform update — zero React reconciliation on scroll
      if (scannerRef.current) {
        const yPx = rect.height * (0.1 + progress * 0.8);
        scannerRef.current.style.transform = `translate3d(0, ${yPx.toFixed(1)}px, 0)`;
      }
      if (carriageRef.current) {
        // Thermal print-head sweeps back and forth as each row prints
        const sweep = (Math.sin(progress * totalItems * Math.PI) * 0.5 + 0.5) * 76 + 10;
        carriageRef.current.style.left = `${sweep.toFixed(1)}%`;
      }

      const nextIdx = Math.min(totalItems - 1, Math.floor(progress * totalItems));
      if (nextIdx !== activeIdxRef.current) {
        activeIdxRef.current = nextIdx;
        setActiveIndex(nextIdx);
      }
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
  }, [totalItems]);

  const scannedCount = String(Math.max(1, activeIndex + 1)).padStart(2, "0");

  let flatCursor = 0;

  return (
    <section
      id="how-it-works"
      className={styles.ledger}
      aria-labelledby="research-ledger-heading"
    >
      <div className={styles.content}>
        <div className={styles.ledgerGrid}>
          <div className={styles.ledgerCopy}>
            <h2 id="research-ledger-heading">
              {title.map((line, i) => (
                <RevealLine key={line} delayMs={i * 90}>
                  {line}
                </RevealLine>
              ))}
            </h2>
            <p>{body}</p>
            <div className={styles.ledgerNumber} aria-live="off">
              <RollingNumber value={scannedCount} />
            </div>
            <div className={styles.countLabel}>
              {countLabel}
              <span>{note}</span>
            </div>
          </div>

          <div className={styles.receiptSlot}>
            <div ref={receiptRef} className={styles.receipt}>
              {/* GPU-composited thermal print-head hairline */}
              <div
                ref={scannerRef}
                className={styles.receiptScanner}
                aria-hidden="true"
              >
                <span ref={carriageRef} className={styles.receiptCarriage} />
              </div>
              <div className={styles.receiptHead}>
                <span>{header[0]}</span>
                <span>{header[1]}</span>
              </div>
              <ol>
                {phases.map((phaseTitle, phaseIndex) => (
                  <li key={phaseTitle}>
                    <div className={styles.receiptPhase}>
                      <span>
                        {String(phaseIndex + 1).padStart(2, "0")} / {phaseTitle}
                      </span>
                      <span>{rows[phaseIndex].length}</span>
                    </div>
                    <ul>
                      {rows[phaseIndex].map((row, rowIndex) => {
                        const itemIndex = flatCursor++;
                        const isActive = itemIndex === activeIndex;
                        const isUpcoming = itemIndex > activeIndex;
                        return (
                          <li
                            key={row}
                            className={styles.receiptRow}
                            data-active={isActive || undefined}
                            data-upcoming={isUpcoming || undefined}
                          >
                            <span>{row}</span>
                            <i aria-hidden="true" />
                            <span>{String(rowIndex + 1).padStart(2, "0")}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                ))}
              </ol>
              <div className={styles.receiptHead}>
                <span>{end[0]}</span>
                <span>{end[1]}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
