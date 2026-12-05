"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Locale } from "@/i18n/config";
import styles from "./reference-research-sections.module.css";

const findings = {
  "zh-CN": [
    {
      quote: "同一个核心行业问题，四个主流模型给出的推荐名单重合度不足 35%——不留原始回答就无法解释差异。",
      author: "多模型横向采样观察",
      meta: "基线研究 · 48 条原始回答",
    },
    {
      quote: "当品牌缺席长尾场景回答时，先核对模型引用的来源页面，再决定补全哪一份结构化资料。",
      author: "语义词图与证据回溯",
      meta: "内容规划 · 可追溯证据链",
    },
    {
      quote: "以相同问题集和参数复测，并用对照组隔离模型版本波动，才能把可见性变化写成可核验结论。",
      author: "干预前后对照复测",
      meta: "团队复核 · ED25519 签名报告",
    },
  ],
  en: [
    {
      quote: "Across four major models on the same category question, recommendation overlap stayed below 35% — without raw answers, differences are guesswork.",
      author: "Multi-model baseline observation",
      meta: "Baseline study · 48 raw responses",
    },
    {
      quote: "When a brand is missing from long-tail answers, inspect the cited source pages first before deciding which documentation to update.",
      author: "Semantic term map & source trace",
      meta: "Content planning · Traceable evidence",
    },
    {
      quote: "Repeat the exact prompt set under matching settings with a control group to separate real visibility gains from model drift.",
      author: "Controlled intervention retest",
      meta: "Team review · Ed25519 signed report",
    },
  ],
} as const;

function AsciiCardOverlay({ seed }: { seed: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const glyphs = " .:-=+*#%@01/AP";
    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      ctx.fillStyle = "#1e1e1c";
      ctx.fillRect(0, 0, w, h);

      const cw = 9;
      const ch = 12;
      const cols = Math.ceil(w / cw);
      const rows = Math.ceil(h / ch);
      ctx.font = `400 10px "CIP Geist Mono", ui-monospace, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const nx = c / cols;
          const ny = r / rows;
          const wave =
            Math.sin((nx * 6 + seed * 1.7) * Math.PI * 0.5) *
              Math.cos((ny * 5 - seed) * Math.PI * 0.5) +
            Math.sin((nx + ny) * 9 + seed);
          const lum = (wave + 2) / 4;
          const idx = Math.min(glyphs.length - 1, Math.max(0, Math.floor(lum * glyphs.length)));
          const alpha = 0.12 + lum * 0.32;
          ctx.fillStyle = `rgba(241, 238, 231, ${alpha.toFixed(2)})`;
          ctx.fillText(glyphs[idx], c * cw + cw * 0.5, r * ch + ch * 0.5);
        }
      }
    };

    draw();
    window.addEventListener("resize", draw);
    return () => window.removeEventListener("resize", draw);
  }, [seed]);

  return <canvas ref={canvasRef} className={styles.posterAscii} aria-hidden="true" />;
}

export function ReferenceShowcaseInteractive({
  locale,
  gallery,
  paths,
}: {
  locale: Locale;
  gallery: [string, string][];
  paths: readonly string[];
}) {
  const items = findings[locale];
  const [slide, setSlide] = useState(0);
  const [typedLen, setTypedLen] = useState<number>(items[0].quote.length);

  const current = items[slide];

  const goToSlide = (nextSlide: number) => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setSlide(nextSlide);
    setTypedLen(reduced ? items[nextSlide].quote.length : 0);
  };

  useEffect(() => {
    const targetLen = current.quote.length;
    const step = targetLen > 90 ? 2 : 1;
    const timer = window.setInterval(() => {
      setTypedLen((prev) => {
        if (prev >= targetLen) {
          window.clearInterval(timer);
          return targetLen;
        }
        const next = prev + step;
        if (next >= targetLen) {
          window.clearInterval(timer);
          return targetLen;
        }
        return next;
      });
    }, 22);
    return () => window.clearInterval(timer);
  }, [current.quote.length, slide]);

  return (
    <>
      <div className={styles.gallery}>
        {paths.map((path, index) => (
          <Link
            key={path}
            href={`/${locale}/${path}`}
            prefetch={false}
            className={styles.posterLink}
          >
            <AsciiCardOverlay seed={index + 1} />
            <div className={styles.posterMeta}>
              <span className={styles.posterIndex}>
                {String(index + 1).padStart(2, "0")} / {locale === "zh-CN" ? "核验入口" : "INSPECT"}
              </span>
              <strong>{gallery[index][0]}</strong>
              <span>{gallery[index][1]}</span>
            </div>
          </Link>
        ))}
      </div>

      {/* Typewriter Findings Carousel matching contentarchitecture.dev */}
      <div className={styles.carousel} aria-label={locale === "zh-CN" ? "研究洞察轮播" : "Research observations"}>
        <div className={styles.carouselHead}>
          <span className={styles.carouselCounter}>
            {String(slide + 1).padStart(2, "0")} / {String(items.length).padStart(2, "0")}
          </span>
          <div className={styles.carouselControls}>
            <button
              type="button"
              aria-label={locale === "zh-CN" ? "上一条" : "Previous"}
              onClick={() => goToSlide((slide - 1 + items.length) % items.length)}
            >
              ←
            </button>
            <button
              type="button"
              aria-label={locale === "zh-CN" ? "下一条" : "Next"}
              onClick={() => goToSlide((slide + 1) % items.length)}
            >
              →
            </button>
          </div>
        </div>
        <blockquote className={styles.carouselQuote}>
          “{current.quote.slice(0, typedLen)}”
          <span className="ca-cursor" aria-hidden="true" />
        </blockquote>
        <div className={styles.carouselFoot}>
          <strong>{current.author}</strong>
          <span>{current.meta}</span>
        </div>
      </div>
    </>
  );
}
