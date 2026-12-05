import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { NextResponse } from "next/server";

/**
 * Handler-level permission matrix.
 *
 * Calls every customer-scoped mutation handler directly with three identities
 * and asserts the guard wiring end to end:
 *
 * - anonymous            → 401
 * - customer_viewer      → 403 (read-only role must not reach any mutation)
 * - operator_viewer      → 403 (operator read-only must not mutate customer data)
 *
 * The db/session/rate-limit seams are module-mocked, so no infrastructure is
 * needed. Requires Node's module-mock flag; `npm run test:auth-matrix` sets it.
 * The runtime complement of this file is scripts/check-api-auth.ts (static)
 * and roles.test.ts (pure role predicates).
 */
test(
  "every customer-scoped mutation rejects anonymous and read-only identities",
  { skip: typeof mock.module !== "function" && "requires --experimental-test-module-mocks" },
  async () => {
    process.env.CIP_LOG_DB_ENABLED = "false";
    process.env.CIP_LOG_LEVEL = "error"; // keep fallback trace logging out of test output

    let currentSession: unknown = null;

    const projectStub = {
      id: "proj1",
      organizationId: "org1",
      brandName: "Acme",
      subjects: [{ id: "subj1", entityType: "BRAND", displayName: "Acme", isPrimary: true }],
      competitors: [],
      _count: { runs: 1, competitors: 0, keywords: 0, queries: 0, actionItems: 0 },
    };

    const runStub = {
      id: "run1",
      projectId: "proj1",
      status: "draft",
      traceId: null,
      queueJobId: null,
      samplingStrategy: {},
      project: { organizationId: "org1" },
    };

    const prismaStub = {
      traceEvent: { create: async () => ({ id: "trace" }) },
      analysisJob: {
        findFirst: async () => null,
        findUnique: async () => null,
        update: async () => ({}),
        updateMany: async () => ({ count: 1 }),
      },
      samplingRun: { findUnique: async () => runStub, update: async () => ({ ...runStub }) },
    };

    // The module-mock method must keep the global tracker as its receiver
    // (an extracted reference loses the internal binding and throws), and
    // @types/node still types the pre-rename `namedExports` while the runtime
    // wants `exports`.
    const mockModule = mock.module.bind(mock) as unknown as (
      specifier: string,
      options: { exports: Record<string, unknown> },
    ) => void;
    mockModule("@/server/auth/session", {
      exports: {
        requireApiSession: async () =>
          currentSession
            ? { ok: true as const, session: currentSession }
            : { ok: false as const, response: NextResponse.json({ error: "Unauthorized." }, { status: 401 }) },
      },
    });
    mockModule("@/server/data/projects", {
      exports: {
        getProject: async () => ({ status: "ready" as const, data: projectStub }),
        listProjects: async () => ({ status: "ready" as const, data: [projectStub] }),
      },
    });
    mockModule("@/server/db", {
      exports: {
        isDatabaseConfigured: () => true,
        getPrisma: () => prismaStub,
      },
    });
    mockModule("@/server/security/rate-limit", {
      exports: {
        enforceOrgRateLimit: async () => ({ allowed: true as const, remaining: 5 }),
        rateLimitBlockedResponse: (message = "Too many requests.") =>
          NextResponse.json({ error: message }, { status: 429 }),
      },
    });

    const p = "proj1";
    type AnyHandler = (request: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
    // Route modules type `params` with their own literal keys; the unified
    // caller shape is compatible at runtime, just not provably to TS.
    const asHandler = (fn: unknown) => fn as AnyHandler;
    const cases: Array<{ handler: AnyHandler; params: Record<string, string> }> = [
      { handler: asHandler((await import("@/app/api/projects/route")).POST), params: {} },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/route")).PATCH), params: { projectId: p } },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/route")).DELETE), params: { projectId: p } },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/competitors/route")).POST), params: { projectId: p } },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/competitors/[competitorId]/route")).DELETE), params: { projectId: p, competitorId: "c1" } },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/runs/route")).POST), params: { projectId: p } },
      { handler: asHandler((await import("@/app/api/runs/[runId]/execute/route")).POST), params: { runId: "run1" } },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/experiments/route")).POST), params: { projectId: p } },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/experiments/[experimentId]/waves/route")).POST), params: { projectId: p, experimentId: "e1" } },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/experiments/[experimentId]/compute/route")).POST), params: { projectId: p, experimentId: "e1" } },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/diagnosis/start/route")).POST), params: { projectId: p } },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/diagnosis/stop-sampling/route")).POST), params: { projectId: p } },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/keywords/generate/route")).POST), params: { projectId: p } },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/queries/generate/route")).POST), params: { projectId: p } },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/opportunities/route")).POST), params: { projectId: p } },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/content/route")).POST), params: { projectId: p } },
      { handler: asHandler((await import("@/app/api/billing/checkout/route")).POST), params: {} },
      { handler: asHandler((await import("@/app/api/billing/paypal/capture/route")).POST), params: {} },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/question-territory/route")).POST), params: { projectId: p } },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/semantic-nebula/route")).POST), params: { projectId: p } },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/semantic-coverage/route")).POST), params: { projectId: p } },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/reports/route")).POST), params: { projectId: p } },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/reports/[reportId]/shares/route")).POST), params: { projectId: p, reportId: "r1" } },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/reports/[reportId]/shares/[shareId]/route")).DELETE), params: { projectId: p, reportId: "r1", shareId: "s1" } },
      { handler: asHandler((await import("@/app/api/projects/[projectId]/evidence/sources/[snapshotId]/route")).PATCH), params: { projectId: p, snapshotId: "snap1" } },
      { handler: asHandler((await import("@/app/api/probe-runs/route")).POST), params: {} },
      { handler: asHandler((await import("@/app/api/probe-runs/[runId]/retry-failed/route")).POST), params: { runId: "run1" } },
    ];

    const identities = [
      { name: "anonymous", session: null },
      {
        name: "customer_viewer",
        session: {
          user: { id: "u1", memberships: [{ organizationId: "org1" }], preferredLocale: "zh-CN" },
          activeOrganization: { id: "org1" },
          role: "customer_viewer",
        },
      },
      {
        name: "operator_viewer",
        session: {
          user: { id: "u2", memberships: [], preferredLocale: "zh-CN" },
          activeOrganization: null,
          role: "operator_viewer",
        },
      },
    ];

    const request = new Request("http://localhost/api-test", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });

    for (const identity of identities) {
      currentSession = identity.session;
      const expectedStatus = identity.session ? 403 : 401;

      for (const { handler, params } of cases) {
        const response = await handler(request, { params: Promise.resolve(params) });
        assert.equal(
          response.status,
          expectedStatus,
          `${identity.name} got ${response.status} (expected ${expectedStatus})`,
        );
      }
    }

    assert.equal(cases.length, 27);
  },
);
