/**
 * Runs once when a Next.js server instance boots, before it serves requests
 * (see node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/instrumentation.md).
 *
 * Catches the "deploys fine, explodes on first AI key write" class of failure:
 * a missing/placeholder DATABASE_URL, a too-short ENCRYPTION_KEY (AES-256-GCM
 * needs real entropy), or a production pod without REDIS_URL (the queue-backed
 * worker path is mandatory there). Production fails startup; development only
 * warns so partial setups can still poke at pages.
 *
 * Instrumentation also bundles for the Edge runtime, where the pg driver
 * cannot load, so the Node-only checks live behind a dynamic import gated on
 * NEXT_RUNTIME (documented way to target one runtime).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }

  const { isDatabaseConfigured } = await import("@/server/db");
  const problems: string[] = [];

  if (!isDatabaseConfigured()) {
    problems.push(
      "DATABASE_URL is missing or uses a placeholder. Copy .env.example to .env and set a PostgreSQL connection string.",
    );
  }

  const encryptionKey = process.env.ENCRYPTION_KEY;
  if (!encryptionKey || encryptionKey.length < 32) {
    problems.push(
      "ENCRYPTION_KEY is missing or shorter than 32 characters. Generate one with: openssl rand -base64 32",
    );
  }

  if (process.env.NODE_ENV === "production" && !process.env.REDIS_URL) {
    problems.push(
      "REDIS_URL is required in production: diagnosis and probe runs must go through the durable queue.",
    );
  }

  if (problems.length === 0) {
    return;
  }

  const report = `Environment validation failed:\n- ${problems.join("\n- ")}`;
  if (process.env.NODE_ENV === "production") {
    throw new Error(report);
  }
  console.error(`[startup] ${report}`);
}
