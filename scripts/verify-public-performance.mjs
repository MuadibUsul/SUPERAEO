import assert from "node:assert/strict";

import { chromium } from "playwright";

const base = new URL(process.env.DESIGN_BASE_URL || "http://127.0.0.1:3000");
const sampleCount = 5;
const captureOnly = process.argv.includes("--capture-only");
const reducedMotion = process.argv.includes("--with-motion") ? "no-preference" : "reduce";
const lcpBudget = process.env.DESIGN_LCP_BUDGET_MS === undefined ? undefined : Number(process.env.DESIGN_LCP_BUDGET_MS);
assert.ok(lcpBudget === undefined || (Number.isFinite(lcpBudget) && lcpBudget > 0), "Set a positive LCP budget in milliseconds");
const profiles = [
  { name: "desktop", transferKiB: 330, artworkWidth: 1340, viewport: { width: 1440, height: 900 } },
  { name: "mobile", transferKiB: 300, artworkWidth: 1005, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
];

function median(values) {
  return values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
}

const browser = await chromium.launch();
try {
  const url = new URL("/zh-CN", base);
  const warmup = await browser.newPage();
  assert.equal((await warmup.goto(url.href))?.status(), 200);
  await warmup.close();

  for (const { name, transferKiB, artworkWidth, ...device } of profiles) {
    const runs = [];
    for (let index = 0; index < sampleCount; index++) {
      const context = await browser.newContext({ ...device, reducedMotion });
      try {
        await context.addInitScript(() => {
          window.publicPageLcp = 0;
          window.publicPageLongTask = 0;
          new PerformanceObserver((list) => {
            window.publicPageLcp = list.getEntries().at(-1)?.startTime ?? 0;
          }).observe({ type: "largest-contentful-paint", buffered: true });
          if (PerformanceObserver.supportedEntryTypes.includes("longtask")) {
            new PerformanceObserver((list) => {
              for (const task of list.getEntries()) {
                window.publicPageLongTask = Math.max(window.publicPageLongTask, task.duration);
              }
            }).observe({ type: "longtask", buffered: true });
          }
        });
        const page = await context.newPage();
        const response = await page.goto(url.href, { waitUntil: "networkidle" });
        assert.equal(response?.status(), 200);
        if (!captureOnly) {
          assert.match(response.headers()["cache-control"] ?? "", /(?:^|,\s*)(?:s-maxage|max-age)=[1-9]\d*/, "The public document must be cacheable");
          const source = await page.locator("img.reference-vortex-graphic").evaluate((image) => ({
            url: image.currentSrc,
            width: image.naturalWidth,
          }));
          assert.equal(source.width, artworkWidth, `${name} selects the intended artwork size`);
          assert.match(source.url, /\.avif$/, "Chrome should receive pre-rendered artwork");
          if (index === 0) {
            const asset = await page.request.get(source.url);
            assert.equal(asset.status(), 200);
            assert.match(asset.headers()["cache-control"] ?? "", /\bimmutable\b/, "Versioned artwork must be immutable");
          }
        }
        await page.waitForFunction(() => window.publicPageLcp > 0);
        const run = await page.evaluate(() => {
          const navigation = performance.getEntriesByType("navigation")[0];
          const resources = performance.getEntriesByType("resource");
          return {
            ttfbMs: Math.round(navigation.responseStart),
            fcpMs: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0),
            lcpMs: Math.round(window.publicPageLcp),
            longestTaskMs: window.publicPageLongTask,
            encodedBytes: navigation.encodedBodySize + resources.reduce((bytes, resource) => bytes + resource.encodedBodySize, 0),
            externalRequests: resources.filter((resource) => new URL(resource.name).origin !== location.origin).length,
            heavyMedia: document.querySelectorAll("main video, main canvas, main iframe").length,
          };
        });
        assert.equal(run.externalRequests, 0, "Homepage assets must be same-origin");
        assert.equal(run.heavyMedia, 0, "Masthead stays usable without video, canvases, or frames");
        runs.push(run);
      } finally {
        await context.close();
      }
    }
    const result = {
      name,
      samples: sampleCount,
      reducedMotion,
      ttfbMs: median(runs.map((run) => run.ttfbMs)),
      fcpMs: median(runs.map((run) => run.fcpMs)),
      lcpMs: median(runs.map((run) => run.lcpMs)),
      longestTaskMs: median(runs.map((run) => run.longestTaskMs)),
      encodedKiB: Math.round(median(runs.map((run) => run.encodedBytes)) / 1024),
      externalRequests: 0,
    };
    console.log(JSON.stringify(result));
    if (!captureOnly) {
      assert.ok(runs.every((run) => run.encodedBytes <= transferKiB * 1024), `${name} first-load transfer must fit within ${transferKiB} KiB`);
      assert.ok(lcpBudget === undefined || result.lcpMs <= lcpBudget, "Median LCP must fit the configured time budget");
    }
  }
} finally {
  await browser.close();
}
