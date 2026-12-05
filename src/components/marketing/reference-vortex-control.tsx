"use client";

import type { PointerEvent } from "react";

import type { Locale } from "@/i18n/config";

function release(event: PointerEvent<HTMLButtonElement>) {
  delete event.currentTarget.dataset.holding;
}

export function ReferenceVortexControl({ locale }: { locale: Locale }) {
  const zh = locale === "zh-CN";

  return (
    <button
      type="button"
      className="reference-vortex-control"
      aria-label={zh ? "按住空格预览字环变化" : "Hold Space to move the text vortex"}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        event.currentTarget.dataset.holding = "true";
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      <span className="reference-vortex-hint" aria-hidden="true">
        <span className="reference-vortex-hint-click">{zh ? "点击并按住" : "CLICK & HOLD"}</span>
        <span className="reference-vortex-hint-tap">{zh ? "触摸并按住" : "TAP & HOLD"}</span>
        <span className="reference-vortex-hint-hold">{zh ? "继续按住" : "KEEP HOLDING"}</span>
        <span className="reference-vortex-hint-release">{zh ? "松开" : "RELEASE"}</span>
      </span>
    </button>
  );
}
