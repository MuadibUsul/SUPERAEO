/**
 * Single home for provider-error classification and retry pacing. The batch
 * executor, single-probe executor, and failure persistence all classify the
 * same provider error strings, so the rules live here once.
 *
 * `isFatalProviderError` matches failures that retrying can never fix (billing,
 * bad credentials); callers surface them as non-retryable CipErrors so the
 * worker does not burn attempts. Rate limits and transient transport errors are
 * retryable with exponential backoff.
 */
export function isRateLimitError(error: string) {
  return /429|rate.?limit|too many requests/i.test(error);
}

export function isFatalProviderError(error: string) {
  return /insufficient balance|insufficient quota|billing|payment required|invalid api key|authentication/i.test(error);
}

export function isRetryableError(error: string) {
  return isRateLimitError(error) || /timeout|network|fetch|temporarily|503|502/i.test(error);
}

export function backoffMs(attempt: number) {
  return Math.min(30000, 750 * 2 ** attempt + Math.floor(Math.random() * 500));
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
