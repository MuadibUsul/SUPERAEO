import assert from "node:assert/strict";
import test from "node:test";

import type { PaymentEvent } from "./payment-gateway";
import { advancePayment, dayMs, type PaymentLedgerState } from "./payment-policy";

const now = new Date("2026-12-03T12:00:00Z");
const order: PaymentLedgerState = {
  mode: "live", status: "pending", amountMinor: 14900, currency: "USD",
  refundedMinor: 0, paidAt: null, paymentMethod: null,
};
const paid: PaymentEvent = {
  id: "evt_charge", mode: "live", kind: "paid", occurredAt: now,
  paymentId: "pay_abcdef", amountMinor: 14900, currency: "usd",
};

test("a full same-mode payment grants 30 days and can extend an existing same-plan pass", () => {
  const currentUntil = new Date(now.getTime() + 3 * dayMs);
  const update = advancePayment(order, paid, now, currentUntil);
  assert.equal(update.patch.status, "paid");
  assert.equal(update.patch.grantFrom?.getTime(), currentUntil.getTime());
  assert.equal(update.patch.grantUntil?.getTime(), currentUntil.getTime() + 30 * dayMs);
  assert.deepEqual(update.movement, { kind: "charge", amountMinor: 14900, reference: "pay_abcdef" });
});

test("sandbox and repeated receipts never extend a live entitlement", () => {
  const sandbox = { ...order, mode: "test" as const };
  assert.throws(() => advancePayment(sandbox, paid, now), /mode/);
  const update = advancePayment(sandbox, { ...paid, mode: "test" }, now);
  assert.equal(update.patch.grantUntil?.getTime(), now.getTime() + 30 * dayMs);
  const repeat = advancePayment({ ...order, status: "paid", paidAt: now }, { ...paid, paymentMethod: "apple_pay" }, now);
  assert.deepEqual(repeat, { patch: { paymentMethod: "apple_pay" } });
});

test("mismatched prices/currencies never fulfill a checkout", () => {
  assert.throws(() => advancePayment(order, { ...paid, amountMinor: 149 }, now), /amount/);
  assert.throws(() => advancePayment(order, { ...paid, currency: "EUR" }, now), /currency/);
});

test("refund deltas do not duplicate and a refund received first blocks entitlement", () => {
  const refund = { ...paid, id: "evt_refund", kind: "refund" as const };
  const paidOrder = { ...order, paidAt: now, status: "paid" as const };
  const half = advancePayment(paidOrder, { ...refund, amountMinor: 5000 }, now);
  assert.equal(half.patch.status, "partially_refunded");
  assert.equal(half.movement?.amountMinor, 5000);
  const newer = { ...paidOrder, ...half.patch };
  assert.equal(advancePayment(newer, { ...refund, amountMinor: 2000 }, now).movement, undefined);
  assert.equal(advancePayment(newer, refund, now).movement?.amountMinor, 9900);
  const first = advancePayment(order, refund, now);
  const late = advancePayment({ ...order, ...first.patch }, paid, now);
  assert.equal(late.patch.status, "refunded");
  assert.equal(late.patch.grantUntil, undefined);
});

test("a lost dispute records only the outstanding balance and disables the pass", () => {
  const current = { ...order, status: "partially_refunded" as const, refundedMinor: 3000, paidAt: now };
  const lost = { ...paid, id: "evt_dispute", kind: "reversed" as const, amountMinor: undefined, currency: undefined };
  const update = advancePayment(current, lost, now);
  assert.equal(update.patch.status, "disputed");
  assert.equal(update.movement?.amountMinor, 11900);
  assert.equal(advancePayment({ ...current, ...update.patch }, lost, now).movement, undefined);
});
