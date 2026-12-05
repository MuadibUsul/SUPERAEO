"use client";

import { useEffect, useRef, useState } from "react";
import type { Locale } from "@/i18n/config";

const PHRASE_EN = "ANSWERPRINT · AI ANSWER VISIBILITY   ";
const PHRASE_ZH = "ANSWERPRINT.DEV · AI ANSWER VISIBILITY   ";

/**
 * Deterministic pseudo-random helper so sparse text arcs look organically
 * architectural (matching contentarchitecture.dev's masked dotted spiral).
 */
function hash01(n: number) {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Renders a subset of concentric dotted rings + organically sparse monospace
 * text arcs ONCE onto an offscreen canvas. During animation we only perform
 * 3 GPU-accelerated drawImage() blits per frame instead of 1,400 fillText() calls.
 */
function buildSpiralLayer(
  size: number,
  dpr: number,
  phrase: string,
  layerIndex: number,
  totalLayers: number,
): HTMLCanvasElement {
  const off = document.createElement("canvas");
  off.width = Math.floor(size * dpr);
  off.height = Math.floor(size * dpr);
  const ctx = off.getContext("2d");
  if (!ctx) return off;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cx = size * 0.5;
  const cy = size * 0.5;
  const ringCount = 15;
  const minR = size * 0.048;
  const maxR = size * 0.49;

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (let i = layerIndex; i < ringCount; i += totalLayers) {
    const t = i / (ringCount - 1);
    const radius = minR + t * (maxR - minR);

    // 1. Ultra-fine concentric dotted orbit (matching contentarchitecture.dev)
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([1, 5.5]);
    ctx.strokeStyle = `rgba(241, 238, 231, ${(0.1 + t * 0.08).toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 2. Sparse, crisp uppercase monospace text along the circle
    const fontSize = Math.round(9 + t * 4.5);
    ctx.font = `400 ${fontSize}px "CIP Geist Mono", ui-monospace, monospace`;

    const charAdvance = fontSize * 0.72;
    const circumference = Math.PI * 2 * radius;
    const repeatCount = Math.max(1, Math.floor(circumference / (phrase.length * charAdvance)));
    const totalChars = repeatCount * phrase.length;
    const angleStep = (Math.PI * 2) / totalChars;
    const ringOffset = hash01(i * 17.3) * Math.PI * 2;

    for (let c = 0; c < totalChars; c++) {
      const ch = phrase[c % phrase.length];
      if (ch === " ") continue;

      const angle = ringOffset + c * angleStep;

      // Organic arc visibility mask: creates the exact signature open gaps
      // and crisp readable clusters seen on contentarchitecture.dev
      const arcWave =
        Math.sin(angle * 2 + i * 1.35) * 0.55 +
        Math.cos(angle * 3 - i * 0.85) * 0.45;
      const charNoise = hash01(i * 313 + c * 7.1);

      if (arcWave < -0.18 && charNoise < 0.86) continue;
      if (arcWave < 0.05 && charNoise < 0.48) continue;

      const x = cx + Math.cos(angle) * radius;
      const y = cy + Math.sin(angle) * radius;

      const alpha =
        arcWave > 0.35
          ? 0.78 + t * 0.2
          : 0.32 + Math.max(0, arcWave + 0.2) * 0.55;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle + Math.PI / 2);
      ctx.fillStyle = `rgba(241, 238, 231, ${Math.min(0.95, alpha).toFixed(2)})`;
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    }
  }

  return off;
}

/**
 * Ultra-lightweight, 120fps GPU-blitted concentric dotted text spiral.
 * Pre-renders 3 ring layers once onto offscreen canvases and composites them
 * with spring physics on click-and-hold and gentle mouse parallax.
 */
export function ReferenceVortexCanvas({
  locale,
  interactive = true,
  className = "",
}: {
  locale: Locale;
  interactive?: boolean;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const holdingRef = useRef(false);
  const pointerRef = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const [holding, setHolding] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const phrase = locale === "zh-CN" ? PHRASE_ZH : PHRASE_EN;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let layerSize = 0;
    let layers: HTMLCanvasElement[] = [];
    let visible = true;
    let rafId = 0;

    let charge = 0;
    let chargeVel = 0;
    let rot = 0;
    let lastTime = performance.now();

    const rebuild = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Build offscreen square large enough to cover diagonal during rotation
      const nextLayerSize = Math.ceil(Math.hypot(width, height) * 1.12);
      if (Math.abs(nextLayerSize - layerSize) > 32 || layers.length === 0) {
        layerSize = nextLayerSize;
        layers = [0, 1, 2].map((idx) =>
          buildSpiralLayer(layerSize, dpr, phrase, idx, 3),
        );
      }
    };

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      // Smooth spring for hold contraction & angular boost
      const target = holdingRef.current ? 1 : 0;
      const stiffness = holdingRef.current ? 16 : 28;
      const damping = holdingRef.current ? 5.6 : 4.6;
      const force = (target - charge) * stiffness - chargeVel * damping;
      chargeVel += force * dt;
      charge += chargeVel * dt;

      // Smooth damped pointer parallax
      const p = pointerRef.current;
      p.x += (p.tx - p.x) * Math.min(1, dt * 7);
      p.y += (p.ty - p.y) * Math.min(1, dt * 7);

      if (!reducedMotion) {
        rot += dt * (0.042 + Math.max(0, charge) * 0.42);
      }

      ctx.fillStyle = "#232323";
      ctx.fillRect(0, 0, width, height);

      const cx = width * 0.5 + p.x * 14;
      const cy = height * 0.5 + p.y * 14;
      const half = layerSize * 0.5;
      const scale = 1 - charge * 0.12;

      // Only 3 GPU texture blits per frame!
      const speeds = [1, -0.78, 0.54];
      for (let i = 0; i < layers.length; i++) {
        const layerScale = scale * (1 - charge * i * 0.015);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot * speeds[i]);
        ctx.scale(layerScale, layerScale);
        ctx.drawImage(layers[i], -half, -half, layerSize, layerSize);
        ctx.restore();
      }

      if (!reducedMotion && visible) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    rebuild();
    draw(performance.now());

    const observer = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? false;
        if (visible && !reducedMotion) {
          lastTime = performance.now();
          cancelAnimationFrame(rafId);
          rafId = window.requestAnimationFrame(draw);
        } else {
          cancelAnimationFrame(rafId);
        }
      },
      { rootMargin: "120px 0px" },
    );
    observer.observe(canvas);

    let resizeTimer = 0;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        rebuild();
        if (reducedMotion || !visible) draw(performance.now());
      }, 120);
    };
    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(resizeTimer);
      observer.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [locale]);

  const zh = locale === "zh-CN";

  return (
    <div className={`reference-vortex ${className}`}>
      <canvas
        ref={canvasRef}
        className="reference-vortex-canvas"
        aria-hidden="true"
      />
      {interactive && (
        <button
          type="button"
          className="reference-vortex-control"
          data-holding={holding || undefined}
          aria-label={zh ? "按住预览字环聚合动效" : "Click and hold to accelerate the text vortex"}
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            pointerRef.current.tx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
            pointerRef.current.ty = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
          }}
          onPointerLeave={() => {
            pointerRef.current.tx = 0;
            pointerRef.current.ty = 0;
          }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            holdingRef.current = true;
            setHolding(true);
          }}
          onPointerUp={() => {
            holdingRef.current = false;
            setHolding(false);
          }}
          onPointerCancel={() => {
            holdingRef.current = false;
            setHolding(false);
          }}
          onLostPointerCapture={() => {
            holdingRef.current = false;
            setHolding(false);
          }}
          onKeyDown={(e) => {
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault();
              holdingRef.current = true;
              setHolding(true);
            }
          }}
          onKeyUp={(e) => {
            if (e.key === " " || e.key === "Enter") {
              holdingRef.current = false;
              setHolding(false);
            }
          }}
        >
          <span className="reference-vortex-hint" aria-hidden="true">
            <span className="reference-vortex-hint-click">{zh ? "点击并按住" : "CLICK & HOLD"}</span>
            <span className="reference-vortex-hint-tap">{zh ? "触摸并按住" : "TAP & HOLD"}</span>
            <span className="reference-vortex-hint-hold">{zh ? "继续按住" : "KEEP HOLDING"}</span>
            <span className="reference-vortex-hint-release">{zh ? "松开释放" : "RELEASE"}</span>
          </span>
        </button>
      )}
    </div>
  );
}
