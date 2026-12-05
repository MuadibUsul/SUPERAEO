import assert from "node:assert/strict";
import test from "node:test";

import type { AuthSession } from "@/server/auth/session";
import { billingActor } from "./checkout-service";

test("only an active organization owner can start or complete a customer checkout", () => {
  const session = (role: string, membershipRole: string, type = "customer") => ({
    role, activeOrganization: { id: "org", type },
    user: { id: "user", memberships: [
      { organizationId: "other", role: "customer_owner" },
      { organizationId: "org", role: membershipRole },
    ] },
  } as unknown as AuthSession);
  assert.deepEqual(billingActor(session("customer_owner", "customer_owner")), { organizationId: "org", userId: "user" });
  assert.equal(billingActor(session("customer_owner", "customer_member")), null);
  assert.equal(billingActor(session("customer_member", "customer_owner")), null);
  assert.equal(billingActor(session("operator_admin", "customer_owner", "internal")), null);
});
