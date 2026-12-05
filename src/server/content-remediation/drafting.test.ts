import assert from "node:assert/strict";
import test from "node:test";

import { buildAuditContentGaps, selectDraftSources } from "./drafting";

test("only measured content weaknesses from a completed crawl become candidates", () => {
  const gaps = buildAuditContentGaps("job-1", {
    output: {
      runId: "run-1",
      siteReadiness: {
        status: "ok",
        readiness: {
          pages: [{
            url: "https://example.com/guide",
            components: [
              { key: "question_coverage", score: 0.2, finding: { en: "No direct answers", zh: "缺少直接回答" } },
              { key: "extractability", score: null, finding: { en: "Unknown", zh: "未测得" } },
              { key: "freshness", score: 0, finding: { en: "No date", zh: "没有日期" } },
            ],
          }],
        },
      },
    },
  }, "zh-CN");

  assert.equal(gaps.length, 1);
  assert.equal(gaps[0]?.reason, "缺少直接回答");
  assert.equal(gaps[0]?.pageUrl, "https://example.com/guide");
  assert.equal(gaps[0]?.runId, "run-1");
  assert.ok(gaps[0]?.suggestedProbeQueries.length);
});

test("Wikipedia worksheet sources exclude first-party, community, Wikipedia and unverified URLs", () => {
  const source = {
    title: "Published record",
    excerpt: "A public excerpt",
    verificationStatus: "SNAPSHOT_CREATED",
    sourceClass: "PROFESSIONAL_MEDIA",
    normalizedUrl: "https://press.example.org/report",
  } as const;
  const candidates = [
    source,
    { ...source, normalizedUrl: "https://news.example.com/report" },
    { ...source, normalizedUrl: "https://example.net/unverified", verificationStatus: "PENDING" },
    { ...source, normalizedUrl: "https://example.net/discussion", sourceClass: "COMMUNITY" },
    { ...source, normalizedUrl: "https://en.wikipedia.org/wiki/Example" },
    { ...source, normalizedUrl: "https://press.example.org/report?token=private" },
    source,
  ] as const;

  assert.deepEqual(selectDraftSources(candidates, "https://example.com", true), [source]);
});
