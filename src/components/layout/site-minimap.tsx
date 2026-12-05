"use client";

import { useEffect, useRef } from "react";

/**
 * Top-right live scroll-synced minimap (96×54px, backdrop-blur-sm, ring-1 white/15)
 * with active viewport indicator and periodic #ff9100 orange scanner beam (5s loop).
 * Updates thumb position via direct DOM ref transform — zero React re-renders on scroll.
 */
export function SiteMinimap() {
  const thumbRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let rafId = 0;

    const update = () => {
      const thumb = thumbRef.current;
      if (!thumb) return;
      const doc = document.documentElement;
      const scrollHeight = Math.max(1, doc.scrollHeight - window.innerHeight);
      const progress = Math.min(1, Math.max(0, window.scrollY / scrollHeight));
      const ratio = Math.min(0.42, Math.max(0.14, window.innerHeight / Math.max(1, doc.scrollHeight)));
      const thumbHeightPct = ratio * 100;
      const topPct = progress * (100 - thumbHeightPct);
      thumb.style.height = `${thumbHeightPct.toFixed(2)}%`;
      thumb.style.top = `${topPct.toFixed(2)}%`;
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

  return (
    <button
      type="button"
      className="site-minimap"
      aria-label="Page overview minimap"
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const clickRatio = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
        const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        window.scrollTo({ top: clickRatio * maxScroll, behavior: "smooth" });
      }}
    >
      <span className="site-minimap-bars" aria-hidden="true" />
      <span
        ref={thumbRef}
        className="site-minimap-viewport"
        aria-hidden="true"
        style={{ top: "0%", height: "18%" }}
      />
      <span className="site-minimap-scan" aria-hidden="true" />
    </button>
  );
}
