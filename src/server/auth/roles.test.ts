import test from "node:test";
import assert from "node:assert/strict";

import {
  canWriteAdmin,
  canWriteCustomerData,
  isOperatorRole,
} from "./roles";
import type { UserRole } from "@/generated/prisma/enums";

type RoleExpectations = {
  operator: boolean;
  customerWrite: boolean;
  adminWrite: boolean;
};

// The full permission matrix. Every value of UserRole must appear here, so a
// new role cannot silently fall through the guards.
const MATRIX: Record<UserRole, RoleExpectations> = {
  platform_owner: { operator: true, customerWrite: true, adminWrite: true },
  operator_admin: { operator: true, customerWrite: true, adminWrite: true },
  operator_viewer: { operator: true, customerWrite: false, adminWrite: false },
  customer_owner: { operator: false, customerWrite: true, adminWrite: false },
  customer_member: { operator: false, customerWrite: true, adminWrite: false },
  customer_viewer: { operator: false, customerWrite: false, adminWrite: false },
};

const ALL_ROLES = Object.keys(MATRIX) as UserRole[];

test("role matrix covers every UserRole value", () => {
  // If this fails, a new role was added to the enum without classifying it in
  // roles.ts and this test — extend both before shipping mutations on it.
  assert.deepEqual(ALL_ROLES.sort(), [
    "customer_member",
    "customer_owner",
    "customer_viewer",
    "operator_admin",
    "operator_viewer",
    "platform_owner",
  ].sort());
});

for (const role of ALL_ROLES) {
  test(`role ${role}: isOperatorRole`, () => {
    assert.equal(isOperatorRole(role), MATRIX[role].operator);
  });

  test(`role ${role}: canWriteCustomerData`, () => {
    assert.equal(canWriteCustomerData(role), MATRIX[role].customerWrite);
  });

  test(`role ${role}: canWriteAdmin`, () => {
    assert.equal(canWriteAdmin(role), MATRIX[role].adminWrite);
  });
}
