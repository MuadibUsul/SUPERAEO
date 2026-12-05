import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * Static gate: every mutation handler (POST/PUT/PATCH/DELETE) in src/app/api
 * must pass through a recognized write guard. This exists because write-role
 * checks (`customer_viewer` must not be able to spend provider tokens) were
 * previously enforced by convention and drifted — 18+ mutation endpoints were
 * reachable by read-only roles. Add new handlers with one of:
 *
 * - requireProjectAccess(projectId, { write: true })
 * - requireWriteSession()
 * - requireAdminApiSession({ write: true })
 * - canWriteCustomerData(role)
 *
 * Handlers whose entire purpose is unauthenticated access (auth flows) are
 * exempt; they are listed below with a reason.
 */

const MUTATION_METHODS = ["POST", "PUT", "PATCH", "DELETE"] as const;

const EXEMPT_ROUTES = new Set(
  [
    "auth/login",
    "auth/signup",
    "auth/logout",
    "billing/webhooks/[provider]", // Incoming provider events are signature-verified.
  ].map((p) => `${p.split("/").join("##")}##route`),
);

const apiRoot = join(process.cwd(), "src", "app", "api");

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

/**
 * Extract the body of `async function NAME(...)` by matching the parameter
 * list's parentheses, then balancing the body's braces. All route handlers in
 * this codebase are declared as named function expressions, so this is exact.
 */
function handlerBody(source: string, method: string): string | null {
  const marker = `async function ${method}(`;
  const start = source.indexOf(marker);
  if (start === -1) return null;

  let index = start + marker.length;
  let depth = 1;
  while (depth > 0 && index < source.length) {
    const char = source[index];
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    index += 1;
  }

  while (index < source.length && source[index] !== "{") {
    if (source[index] === ";") return null;
    index += 1;
  }

  let braceDepth = 0;
  const bodyStart = index;
  while (index < source.length) {
    const char = source[index];
    if (char === "{") braceDepth += 1;
    if (char === "}") {
      braceDepth -= 1;
      if (braceDepth === 0) {
        return source.slice(bodyStart, index + 1);
      }
    }
    index += 1;
  }

  return null;
}

type Violation = { file: string; method: string; reason: string };

function checkHandler(file: string, method: string, body: string): string | null {
  const isAdmin = body.includes("requireAdminApiSession(");
  const isProject = body.includes("requireProjectAccess(");
  const hasExplicitRoleCheck =
    body.includes("requireWriteSession(") || body.includes("canWriteCustomerData(");

  if (isAdmin) {
    // Operator mutations must require the write subset of operator roles, not
    // just any operator (operator_viewer included).
    if (!body.includes("write: true")) {
      return "admin mutation calls requireAdminApiSession without { write: true }";
    }
    return null;
  }

  if (isProject) {
    if (!body.includes("write: true")) {
      return "mutation calls requireProjectAccess without { write: true } (read access must not mutate)";
    }
    return null;
  }

  if (hasExplicitRoleCheck) {
    return null;
  }

  return "no recognized write guard (requireProjectAccess {write:true} / requireWriteSession / requireAdminApiSession {write:true} / canWriteCustomerData)";
}

function main() {
  if (!existsSync(apiRoot)) {
    console.error(`API route root not found: ${apiRoot}`);
    process.exit(1);
  }

  const violations: Violation[] = [];
  let checked = 0;

  for (const file of collectRouteFiles(apiRoot)) {
    if (EXEMPT_ROUTES.has(routeKey(file))) continue;

    const source = readFileSync(file, "utf8");
    const relativeFile = relative(process.cwd(), file);

    for (const method of MUTATION_METHODS) {
      if (!source.includes(`async function ${method}(`)) continue;

      const body = handlerBody(source, method);
      if (body === null) {
        violations.push({ file: relativeFile, method, reason: "could not parse handler body" });
        continue;
      }

      checked += 1;
      const reason = checkHandler(file, method, body);
      if (reason) {
        violations.push({ file: relativeFile, method, reason });
      }
    }
  }

  if (violations.length > 0) {
    console.error("API mutation routes failing the write-guard check:");
    for (const violation of violations) {
      console.error(`- ${violation.file} [${violation.method}]: ${violation.reason}`);
    }
    process.exit(1);
  }

  console.log(`API write-guard coverage passed for ${checked} mutation handler(s).`);
}

main();
