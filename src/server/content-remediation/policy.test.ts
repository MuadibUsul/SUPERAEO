import assert from "node:assert/strict";
import test from "node:test";

import { nextContentStatus, projectTargetUrl, publicationReceipt } from "./policy";

test("only a fresh draft or a definitely failed automatic attempt can publish", () => {
  assert.equal(nextContentStatus("draft", "approve", true), "publishing");
  assert.equal(nextContentStatus("draft", "approve", false), "manual_review");
  assert.equal(nextContentStatus("draft", "retry", true), undefined);
  assert.equal(nextContentStatus("publish_failed", "retry", true), "publishing");
  assert.equal(nextContentStatus("publish_failed", "retry", false), undefined);
  assert.equal(nextContentStatus("publishing", "approve", true), undefined);
  assert.equal(nextContentStatus("publish_unknown", "retry", true), undefined);
  assert.equal(nextContentStatus("publish_unknown", "record", true), "recorded");
  assert.equal(nextContentStatus("published", "save", true), undefined);
  assert.equal(nextContentStatus("rejected", "approve", true), undefined);
});

test("content targets must belong to the project and exclude local services and credentials", () => {
  assert.equal(projectTargetUrl("https://example.com/", "https://docs.example.com/a#heading"), "https://docs.example.com/a");
  assert.equal(projectTargetUrl("example.com", "https://example.com.evil.test/"), undefined);
  assert.equal(projectTargetUrl("example.com", "https://user@example.com/"), undefined);
  assert.equal(projectTargetUrl("example.com", "https://example.com:8443/"), undefined);
  assert.equal(projectTargetUrl("127.0.0.1", "https://127.0.0.1/"), undefined);
});

test("manual receipts on named venues must be direct links to an appropriate page", () => {
  assert.equal(publicationReceipt("reddit", "https://www.reddit.com/r/tool/comments/abc/topic/"), "https://www.reddit.com/r/tool/comments/abc/topic/");
  assert.equal(publicationReceipt("reddit", "https://www.reddit.com/r/tool/"), undefined);
  assert.equal(publicationReceipt("reddit", "https://reddit.com.evil.test/comments/x"), undefined);
  assert.equal(publicationReceipt("wikipedia", "https://en.wikipedia.org/wiki/Talk:Example"), "https://en.wikipedia.org/wiki/Talk:Example");
  assert.equal(publicationReceipt("wikipedia", "https://en.wikipedia.org/"), undefined);
  assert.equal(publicationReceipt("forum", "https://[::1]/thread/4"), undefined);
});
