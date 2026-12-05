import assert from "node:assert/strict";

import { chromium } from "playwright";

const base = process.env.DESIGN_BASE_URL || "http://127.0.0.1:3000";
const rate = Number(process.env.DESIGN_CPU_RATE || 4);
const captureOnly = process.argv.includes("--capture-only");
const profiles = [
  { name: "desktop", viewport: { width: 1440, height: 900 } },
  { name: "mobile", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
];
const phases = [
  { name: "idle", from: 0, to: 0, duration: 1000 },
  { name: "masthead", from: 0, to: 1.85, duration: 1800 },
  { name: "research", from: 2.1, to: 3.75, duration: 1800 },
];

assert.ok(Number.isFinite(rate) && rate >= 1, "Set a CPU slowdown of at least 1");

function median(values) {
  return values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
}

async function layoutCount(session) {
  const { metrics } = await session.send("Performance.getMetrics");
  return metrics.find(({ name }) => name === "LayoutCount").value;
}

async function measure(page, session, { from, to, duration }) {
  await page.evaluate((start) => scrollTo({ top: start * innerHeight, behavior: "instant" }), from);
  await page.waitForTimeout(180);
  const before = await layoutCount(session);
  const frameMetrics = await page.evaluate(({ from, to, duration }) => new Promise((resolve) => {
    const gaps = [];
    const height = innerHeight;
    let start;
    let previous;

    function frame(time) {
      start ??= time;
      if (previous !== undefined) gaps.push(time - previous);
      previous = time;
      if (from !== to) {
        const progress = Math.min(1, (time - start) / duration);
        scrollTo({ top: (from + (to - from) * progress) * height, behavior: "instant" });
      }
      if (time - start >= duration) {
        gaps.sort((a, b) => a - b);
        resolve({
          p95Ms: Math.round(gaps[Math.ceil(gaps.length * .95) - 1]),
          maxMs: Math.round(gaps.at(-1)),
          over50Ms: gaps.filter((gap) => gap > 50).length,
        });
      } else {
        requestAnimationFrame(frame);
      }
    }

    requestAnimationFrame(frame);
  }), { from, to, duration });
  return { ...frameMetrics, layouts: await layoutCount(session) - before };
}

const browser = await chromium.launch({ channel: process.env.DESIGN_CHROMIUM_CHANNEL || undefined });
const regressionFailures = [];
try {
  for (const { name, ...device } of profiles) {
    const runs = [];
    for (let index = 0; index < 3; index++) {
      const context = await browser.newContext({ ...device, reducedMotion: "no-preference" });
      try {
        const page = await context.newPage();
        assert.equal((await page.goto(new URL("/zh-CN", base).href, { waitUntil: "networkidle" }))?.status(), 200);
        await page.evaluate(() => document.fonts.ready);
        const loops = await page.evaluate(() => document.getAnimations().filter((animation) =>
          animation.effect?.getTiming().iterations === Infinity).length);
        if (!captureOnly && loops > 0) regressionFailures.push(`${name} has ${loops} continuously looping animations`);

        const session = await context.newCDPSession(page);
        await session.send("Performance.enable");
        await session.send("Emulation.setCPUThrottlingRate", { rate });
        const run = {};
        for (const phase of phases) run[phase.name] = await measure(page, session, phase);
        runs.push(run);
      } finally {
        await context.close();
      }
    }
    for (const { name: phase } of phases) {
      const metrics = Object.fromEntries(Object.keys(runs[0][phase]).map((key) => [
        key,
        median(runs.map((run) => run[phase][key])),
      ]));
      console.log(JSON.stringify({ device: name, phase, cpuSlowdown: rate, samples: runs.length, ...metrics }));
      if (!captureOnly && (metrics.p95Ms > 50 || metrics.maxMs > 200 || metrics.over50Ms > 4 || metrics.layouts > 12)) {
        regressionFailures.push(`${name} ${phase} exceeded the frame or layout budget`);
      }
    }
  }
  assert.deepEqual(regressionFailures, [], "Homepage motion regression");
} finally {
  await browser.close();
}
