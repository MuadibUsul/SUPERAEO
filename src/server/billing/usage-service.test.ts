import assert from "node:assert/strict";
import { test } from "node:test";

import { canCreateProject, getOrganizationUsage } from "./usage-service";

test("archived projects release their active slot while completed audits still count", async (t) => {
  const globals = globalThis as typeof globalThis & { __cipPrisma?: unknown };
  const previousClient = globals.__cipPrisma;
  const previousDatabaseUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgresql://tests@localhost:5432/usage-service-tests";
  t.after(() => {
    globals.__cipPrisma = previousClient;
    if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousDatabaseUrl;
  });

  const countProjects = t.mock.fn(async ({ where }: { where: { organizationId: string; deletedAt?: null } }) =>
    where.deletedAt === null ? 0 : 1,
  );
  const countAudits = t.mock.fn(async ({ where }: { where: { project: { organizationId: string } } }) =>
    Number(where.project.organizationId === "org"),
  );
  globals.__cipPrisma = {
    organization: { findUnique: async () => ({ id: "org", plan: "free", quotaOverrides: null, planRenewsAt: null }) },
    billingOrder: { findMany: async () => [] },
    project: { count: countProjects },
    analysisJob: { count: countAudits },
    cognitionExperiment: { count: async () => 0 },
    organizationMember: { count: async () => 1 },
  };

  assert.deepEqual(await canCreateProject("org"), { allowed: true });
  const usage = await getOrganizationUsage("org");
  assert.deepEqual(usage?.metrics.find(({ key }) => key === "projects"), {
    key: "projects", used: 0, limit: 1, exceeded: false,
  });
  assert.ok(countProjects.mock.calls.every(({ arguments: [input] }) =>
    input.where.organizationId === "org" && input.where.deletedAt === null,
  ));
  assert.deepEqual(usage?.metrics.find(({ key }) => key === "auditsPerMonth"), {
    key: "auditsPerMonth", used: 1, limit: 2, exceeded: false,
  });
  assert.deepEqual(countAudits.mock.calls[0]?.arguments[0].where.project, { organizationId: "org" });
});
