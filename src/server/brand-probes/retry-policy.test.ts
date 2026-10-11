import assert from "node:assert/strict";
import test from "node:test";

import {
  backoffMs,
  isFatalProviderError,
  isRateLimitError,
  isRetryableError,
} from "./retry-policy";

test("classifies rate-limit errors across provider wordings", () => {
  for (const error of [
    "HTTP 429 Too Many Requests",
    "rate limit exceeded",
    "RateLimitError from upstream",
  ]) {
    assert.equal(isRateLimitError(error), true, error);
  }
  assert.equal(isRateLimitError("invalid api key"), false);
});

test("classifies fatal provider errors as non-retryable", () => {
  for (const error of [
    "Insufficient Balance: please top up",
    "402 Payment Required",
    "Invalid API key provided",
    "authentication failed",
  ]) {
    assert.equal(isFatalProviderError(error), true, error);
    // Fatal errors are never treated as merely retryable.
    assert.equal(isRetryableError(error), false, error);
  }
  assert.equal(isFatalProviderError("timeout while fetching"), false);
});

test("classifies transient transport errors as retryable", () => {
  for (const error of [
    "request timeout",
    "network connection reset",
    "fetch failed",
    "upstream returned 503",
  ]) {
    assert.equal(isRetryableError(error), true, error);
  }
  assert.equal(isRetryableError("schema validation failed"), false);
});

test("backoff grows exponentially and stays bounded", () => {
  assert.ok(backoffMs(0) < backoffMs(1));
  assert.ok(backoffMs(1) < backoffMs(2));
  for (let attempt = 0; attempt <= 20; attempt += 1) {
    const ms = backoffMs(attempt);
    assert.ok(ms >= 750, `attempt ${attempt}: ${ms}`);
    assert.ok(ms <= 30000, `attempt ${attempt}: ${ms}`);
  }
});
