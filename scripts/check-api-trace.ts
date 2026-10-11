import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const apiRoot = join(process.cwd(), "src", "app", "api");

// Un-traced by design: these are the only two unauthenticated public endpoints
// and PROJECT.md §4.4 documents them as exempt from the trace wrapper (the
// report-verify endpoint is additionally rate-limited and noindex).
const EXEMPT_ROUTE_PREFIXES = ["public/keys/", "public/verify/"].map(
  (p) => p.split("/").join("##"),
);

function collectRouteFiles(dir: string): string[] {
  const files: string[] = [];

  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const stats = statSync(path);

    if (stats.isDirectory()) {
      files.push(...collectRouteFiles(path));
      continue;
    }

    if (entry === "route.ts") {
      files.push(path);
    }
  }

  return files;
}

function routeKey(file: string) {
  return relative(apiRoot, file).split(".")[0].split(/[\\/]/).join("##");
}

function isExempt(file: string) {
  const key = routeKey(file);
  return EXEMPT_ROUTE_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function main() {
  if (!existsSync(apiRoot)) {
    console.error(`API route root not found: ${apiRoot}`);
    process.exit(1);
  }

  const routeFiles = collectRouteFiles(apiRoot);
  const exemptCount = routeFiles.filter(isExempt).length;
  const uncovered = routeFiles.filter((file) => {
    if (isExempt(file)) return false;
    const source = readFileSync(file, "utf8");
    return !source.includes("withApiTrace");
  });

  if (uncovered.length > 0) {
    console.error("API routes missing withApiTrace:");
    for (const file of uncovered) {
      console.error(`- ${relative(process.cwd(), file)}`);
    }
    process.exit(1);
  }

  console.log(`API trace coverage passed for ${routeFiles.length - exemptCount} route file(s) (${exemptCount} exempt).`);
}

main();
