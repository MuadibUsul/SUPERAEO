import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import { getFeaturedNebula } from "./featured-nebula";

function stubSnapshotRead<T>(
  t: TestContext,
  projectId: string | undefined,
  read: (query: unknown) => Promise<T>,
  databaseUrl: string | undefined = "postgresql://tests@localhost:5432/featured-nebula-tests",
) {
  const globals = globalThis as typeof globalThis & { __cipPrisma?: unknown };
  const previousClient = globals.__cipPrisma;
  const values = { HOME_FEATURED_PROJECT_ID: projectId, DATABASE_URL: databaseUrl };
  const previousValues = Object.entries(values).map(([key, value]) => {
    const previous = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
    return [key, previous] as const;
  });
  const findFirst = t.mock.fn(read);
  globals.__cipPrisma = { semanticNebulaSnapshot: { findFirst } };
  t.after(() => {
    globals.__cipPrisma = previousClient;
    for (const [key, value] of previousValues) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  return findFirst.mock;
}

test("featured nebula never reads the database when the public pin is unset or blank", async (t) => {
  for (const [name, pin] of [["unset", undefined], ["whitespace", "  "]] as const) {
    await t.test(name, async (subtest) => {
      const find = stubSnapshotRead(subtest, pin, async () => null);
      assert.equal(await getFeaturedNebula(), null);
      assert.equal(find.callCount(), 0);
    });
  }
});

test("featured nebula selects one active pinned project's overall snapshot and exposes only figure data", async (t) => {
  const find = stubSnapshotRead(t, " approved-project ", async () => ({
    subject: { displayName: " Public sample " },
    project: { brandName: "Fallback brand" },
    nodeJson: [{
      id: "internal-node-id",
      term: "Findability",
      termType: "FUNCTIONAL",
      semanticGravity: 63,
      x: 0.3,
      y: -0.2,
      z: 0.1,
      examples: [{ question: "Private question", excerpt: "Private answer" }],
    }],
  }));

  assert.deepEqual(await getFeaturedNebula(), {
    subjectName: "Public sample",
    nodes: [{ label: "Findability", type: "activity", strength: 0.63 }],
  });
  assert.equal(find.callCount(), 1);
  assert.deepEqual(find.calls[0].arguments[0], {
    where: { projectId: "approved-project", scope: "OVERALL", project: { deletedAt: null } },
    orderBy: { createdAt: "desc" },
    select: {
      nodeJson: true,
      subject: { select: { displayName: true } },
      project: { select: { brandName: true } },
    },
  });
});

test("featured nebula falls back when the approved snapshot disappears or the database becomes unavailable", async (t) => {
  const find = stubSnapshotRead<unknown>(t, "approved-project", async () => ({
    subject: { displayName: "Public sample" },
    project: { brandName: "Fallback brand" },
    nodeJson: [{ term: "Findability" }],
  }));
  assert.ok(await getFeaturedNebula());
  find.mockImplementation(async () => null);
  assert.equal(await getFeaturedNebula(), null);
  find.mockImplementation(async () => { throw new Error("database unavailable"); });
  assert.equal(await getFeaturedNebula(), null);
  assert.equal(find.callCount(), 3);
});

test("featured nebula falls back when the database is not configured", async (t) => {
  const find = stubSnapshotRead(t, "approved-project", async () => null, "");
  assert.equal(await getFeaturedNebula(), null);
  assert.equal(find.callCount(), 0);
});

test("featured nebula falls back when a snapshot contains no valid term labels", async (t) => {
  stubSnapshotRead(t, "approved-project", async () => ({
    subject: { displayName: "Public sample" },
    project: { brandName: "Fallback brand" },
    nodeJson: [{ term: { unexpected: "metadata" } }, { term: 123 }, { term: " " }, null],
  }));
  assert.equal(await getFeaturedNebula(), null);
});
