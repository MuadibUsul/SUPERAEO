"use client";

import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * Per-character vertical odometer roll on hover, matching contentarchitecture.dev:
 * 520ms cubic-bezier(0.23, 1, 0.32, 1) with 28ms stagger per character.
 */
export function OdometerText({
  text,
  className = "",
}: {
  text: string;
  className?: string;
}) {
  const chars = Array.from(text);
  return (
    <span className={`ca-odo ${className}`} aria-label={text}>
      {chars.map((char, idx) =>
        char === " " ? (
          <span key={idx} className="ca-odo-space" aria-hidden="true">
            &nbsp;
          </span>
        ) : (
          <span
            key={idx}
            className="ca-odo-char"
            aria-hidden="true"
            style={{ "--odo-idx": idx } as React.CSSProperties}
          >
            <span className="ca-odo-strip">
              <span>{char}</span>
              <span>{char}</span>
            </span>
          </span>
        ),
      )}
    </span>
  );
}

/**
 * Ticket-notched split-pill button with genuine inward semicircular SVG connector
 * notches, optional #ff9100 status-ping dot, and per-character odometer hover.
 */
export function TicketButton({
  href,
  left,
  right,
  variant = "dark",
  showSignal = true,
  ariaLabel,
  className = "",
  onClick,
}: {
  href?: string;
  left: string;
  right?: string;
  variant?: "dark" | "ghost" | "paper";
  showSignal?: boolean;
  ariaLabel?: string;
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLAnchorElement | HTMLButtonElement>) => void;
}) {
  const inner = (
    <>
      <span className="ca-ticket-seg" data-text="">
        <OdometerText text={left} />
      </span>
      {right ? (
        <>
          <svg
            className="ca-ticket-connector"
            data-connector=""
            viewBox="0 0 12 48"
            width="12"
            height="48"
            aria-hidden="true"
            preserveAspectRatio="none"
          >
            <path
              d="M0 0 H12 V48 H0 V0 Z M6 0 A6 6 0 0 0 6 0 Z"
              fill="none"
            />
            <path
              d="M0 0 C3.5 0 4.5 5 6 5 C7.5 5 8.5 0 12 0 L12 48 C8.5 48 7.5 43 6 43 C4.5 43 3.5 48 0 48 Z"
              fill="currentColor"
            />
          </svg>
          <span className="ca-ticket-seg ca-ticket-seg--right" data-text="">
            <OdometerText text={right} />
            {showSignal && (
              <span className="ca-status-dot" aria-hidden="true">
                <span className="ca-status-ping" />
              </span>
            )}
          </span>
        </>
      ) : null}
    </>
  );

  const classes = `ca-ticket-btn ca-ticket-btn--${variant} ${className}`;

  if (href) {
    return (
      <Link
        href={href}
        prefetch={false}
        className={classes}
        aria-label={ariaLabel}
        onClick={onClick as React.MouseEventHandler<HTMLAnchorElement>}
      >
        {inner}
      </Link>
    );
  }

  return (
    <button
      type="button"
      className={classes}
      aria-label={ariaLabel}
      onClick={onClick as React.MouseEventHandler<HTMLButtonElement>}
    >
      {inner}
    </button>
  );
}

/**
 * Rolling numeric odometer that smoothly animates every digit vertically
 * whenever `value` changes (e.g. pricing plan switch or scroll-driven ledger count).
 */
export function RollingNumber({
  value,
  className = "",
}: {
  value: string;
  className?: string;
}) {
  const chars = Array.from(value);
  return (
    <span className={`ca-roll-num ${className}`} aria-label={value}>
      {chars.map((char, idx) => {
        const digit = Number(char);
        if (!Number.isNaN(digit) && char >= "0" && char <= "9") {
          return (
            <span key={idx} className="ca-roll-digit" aria-hidden="true">
              <span
                className="ca-roll-track"
                style={{
                  transform: `translateY(${-digit * 10}%)`,
                  transitionDelay: `${idx * 36}ms`,
                }}
              >
                {["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                  <span key={d} className="ca-roll-cell">
                    {d}
                  </span>
                ))}
              </span>
            </span>
          );
        }
        return (
          <span key={idx} className="ca-roll-static" aria-hidden="true">
            {char}
          </span>
        );
      })}
    </span>
  );
}

/**
 * Razor-sharp, zero-idle-CPU HTML5 Canvas ASCII Dissolve Seam between light (#f1eee7)
 * and dark (#232323) sections — matches contentarchitecture.dev's crisp code-token
 * and block scatter dissolve without any continuous animation loop.
 */
export function AsciiDissolveSeam({
  reverse = false,
}: {
  reverse?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const topColor = reverse ? "#232323" : "#f1eee7";
    const bottomColor = reverse ? "#f1eee7" : "#232323";
    const tokens = [
      "SAMPLE",
      "MODEL",
      "HASH",
      "TRACE",
      "RETEST",
      "ED25519",
      "BASELINE",
      "PROMPT",
      "EVIDENCE",
      "ANSWERPRINT",
      "VERIFY",
      "CONTROL",
      "SIGN",
      "RAW",
      "DIFF",
      "01",
    ];

    const hash = (n: number) => {
      const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
      return s - Math.floor(s);
    };

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Base split fill
      ctx.fillStyle = topColor;
      ctx.fillRect(0, 0, width, height);

      const blockW = width < 640 ? 10 : 12;
      const blockH = width < 640 ? 12 : 14;
      const cols = Math.ceil(width / blockW);
      const rows = Math.ceil(height / blockH);

      ctx.font = `500 10px "CIP Geist Mono", ui-monospace, monospace`;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";

      // 1. Crisp stepped pixel blocks dissolving across the seam band
      for (let r = 0; r < rows; r++) {
        const ny = (r + 0.5) / rows;
        for (let c = 0; c < cols; c++) {
          const h = hash(c * 19.3 + r * 41.7 + (reverse ? 7 : 0));
          const wave = Math.sin(c * 0.14) * 0.08 + Math.cos(c * 0.31) * 0.05;
          const threshold = 0.48 + wave;

          if (ny > threshold + 0.14) {
            ctx.fillStyle = bottomColor;
            ctx.fillRect(c * blockW, r * blockH, blockW + 0.5, blockH + 0.5);
          } else if (ny > threshold - 0.18) {
            const p = (ny - (threshold - 0.18)) / 0.32;
            if (h < p * 0.92) {
              ctx.fillStyle = bottomColor;
              ctx.fillRect(c * blockW, r * blockH, blockW + 0.5, blockH + 0.5);
            }
          }
        }
      }

      // 2. Crisp scattered monospace code tokens riding along both sides of the dissolve edge
      const tokenCount = Math.floor(width / 22);
      for (let i = 0; i < tokenCount; i++) {
        const rx = hash(i * 13.7 + 1.1);
        const ry = hash(i * 29.3 + 5.7);
        const rt = hash(i * 53.1 + 9.2);
        const x = rx * (width - 50);
        const y = height * (0.22 + ry * 0.56);
        const token = tokens[Math.floor(rt * tokens.length)];
        const inBottom = y > height * 0.5;

        // Occasional inverted badge chip (signature detail from contentarchitecture.dev)
        if (rt > 0.78) {
          const tw = ctx.measureText(token).width + 6;
          ctx.fillStyle = inBottom ? topColor : bottomColor;
          ctx.fillRect(x - 3, y - 6, tw, 12);
          ctx.fillStyle = inBottom ? bottomColor : topColor;
          ctx.fillText(token, x, y + 0.5);
        } else {
          ctx.fillStyle = inBottom
            ? reverse
              ? "rgba(35, 35, 35, 0.52)"
              : "rgba(241, 238, 231, 0.52)"
            : reverse
              ? "rgba(241, 238, 231, 0.52)"
              : "rgba(35, 35, 35, 0.52)";
          ctx.fillText(token, x, y);
        }
      }
    };

    draw();
    let timer = 0;
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(draw, 120);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, [reverse]);

  return (
    <div
      className="ca-ascii-seam"
      data-reverse={reverse || undefined}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="ca-ascii-seam-canvas" />
    </div>
  );
}

/**
 * Zero-CPU ambient monospace text wall behind dark sections (#232323),
 * rendered purely via a repeating SVG pattern so scrolling stays locked at 120fps.
 */
export function AmbientAsciiField({
  focused = false,
}: {
  focused?: boolean;
}) {
  return (
    <div
      className="ca-ambient-field"
      data-focused={focused || undefined}
      aria-hidden="true"
    />
  );
}

/**
 * Scroll-reveal line wrapper (mirrors data-split="lines" vertical mask reveal).
 */
export function RevealLine({
  children,
  delayMs = 0,
  className = "",
}: {
  children: ReactNode;
  delayMs?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.dataset.revealed = "true";
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          el.dataset.revealed = "true";
          observer.disconnect();
        }
      },
      { threshold: 0.15, rootMargin: "0px 0px -40px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <span className={`ca-reveal-mask ${className}`}>
      <span
        ref={ref}
        className="ca-reveal-inner"
        style={{ transitionDelay: `${delayMs}ms` }}
      >
        {children}
      </span>
    </span>
  );
}
