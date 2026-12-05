"use client";

import { useEffect, useRef, useState } from "react";
import type { Locale } from "@/i18n/config";
import { OdometerText } from "./motion-primitives";

const frames = {
  "zh-CN": [
    ["采样", "同一个问题，交给多个模型。"],
    ["比较", "追踪回答中的提及、推荐、引用和分歧。"],
    ["核验", "把判断关联到原始回答，再用复测检验变化。"],
  ],
  en: [
    ["Sample", "Ask the same question across multiple models."],
    ["Compare", "Find mentions, recommendations, citations, and disagreements."],
    ["Verify", "Trace each finding to an answer and retest it."],
  ],
} as const;

export function ReferenceReel({ locale }: { locale: Locale }) {
  const zh = locale === "zh-CN";
  const label = zh ? "观看演示" : "Watch reel";
  const dialog = useRef<HTMLDialogElement>(null);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const order = frames[locale];

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setFrame((current) => (current + 1) % order.length), 3_500);
    return () => window.clearInterval(timer);
  }, [order.length, playing]);

  return (
    <>
      <a
        href="#research-evidence"
        className="ca-ticket-btn ca-ticket-btn--ghost"
        aria-haspopup="dialog"
        onClick={(event) => {
          if (!dialog.current?.showModal) return;
          event.preventDefault();
          setFrame(0);
          dialog.current.showModal();
          setPlaying(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
        }}
      >
        <span className="ca-ticket-seg" data-text="">
          <OdometerText text={label} />
        </span>
      </a>
      <dialog ref={dialog} className="reference-reel" aria-label={label} onClose={() => setPlaying(false)}>
        <form method="dialog" className="reference-reel-close">
          <button type="submit"><i aria-hidden="true">X</i><span>{zh ? "关闭" : "Close"}</span></button>
        </form>
        <div className="reference-reel-content" aria-live={playing ? "off" : "polite"}>
          <p className="reference-kicker">{zh ? "认知审计 · 演示" : "Cognition audit · Demo"}</p>
          <p className="reference-reel-frame" key={frame}>{order[frame][0]}</p>
          <p>{order[frame][1]}</p>
        </div>
        <div className="reference-reel-controls">
          {order.map(([name], index) => (
            <button key={name} type="button" aria-pressed={index === frame} onClick={() => { setPlaying(false); setFrame(index); }}>
              {String(index + 1).padStart(2, "0")}. {name}
            </button>
          ))}
          <button type="button" onClick={() => setPlaying(!playing)}>{playing ? (zh ? "暂停" : "Pause") : (zh ? "播放" : "Play")}</button>
        </div>
      </dialog>
    </>
  );
}
