import { NextResponse } from "next/server";

import { canWriteCustomerData } from "@/server/auth/roles";
import { requireApiSession, type AuthSession } from "@/server/auth/session";
import { getProject, type ProjectWithCompetitors } from "@/server/data/projects";

type Failure = {
  ok: false;
  response: NextResponse;
};

export type WriteSessionResult =
  | { ok: true; session: AuthSession }
  | Failure;

export type ProjectAccessResult =
  | { ok: true; session: AuthSession; project: ProjectWithCompetitors }
  | Failure;

/**
 * Session + customer write-role check for mutations that are not scoped to a
 * project path (e.g. project creation). Project-scoped handlers should prefer
 * `requireProjectAccess`, which also re-checks the role after the project is
 * resolved.
 */
export async function requireWriteSession(): Promise<WriteSessionResult> {
  const auth = await requireApiSession();

  if (!auth.ok) {
    return auth;
  }

  if (!canWriteCustomerData(auth.session.role)) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: "Forbidden." }, { status: 403 }),
    };
  }

  return { ok: true as const, session: auth.session };
}

/**
 * Single funnel for project-scoped API handlers: session → optional write-role
 * check → membership-scoped project lookup. `write: true` is what keeps
 * `customer_viewer` (and `operator_viewer`) off mutation endpoints; without it
 * every caller who can read a project could also mutate it.
 */
export async function requireProjectAccess(
  projectId: string,
  { write = false }: { write?: boolean } = {},
): Promise<ProjectAccessResult> {
  const auth = await requireApiSession();

  if (!auth.ok) {
    return auth;
  }

  if (write && !canWriteCustomerData(auth.session.role)) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: "Forbidden." }, { status: 403 }),
    };
  }

  const state = await getProject(projectId, auth.session);

  if (state.status !== "ready") {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: state.message },
        { status: state.status === "not-configured" ? 503 : 500 },
      ),
    };
  }

  if (!state.data) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: "Project not found." }, { status: 404 }),
    };
  }

  return { ok: true as const, session: auth.session, project: state.data };
}
