import assert from "node:assert/strict";
import test from "node:test";

import {
  billingOperationsFilter,
  formatBillingMoney,
  summarizeBillingOrders,
  summarizeBillingMovements,
} from "./operations";

test("billing operations defaults to live and computes inclusive calendar dates in UTC", () => {
  const now = new Date("2026-12-03T00:20:00.000Z");
  const query = billingOperationsFilter({}, now);
  assert.equal(query.mode, "live");
  assert.equal(query.days, 30);
  assert.equal(query.from.toISOString(), "2026-11-04T00:00:00.000Z");
  assert.equal(query.to.toISOString(), now.toISOString());

  const filtered = billingOperationsFilter({ mode: "test", days: "7", status: "refunded", page: "2" }, now);
  assert.equal(filtered.mode, "test");
  assert.equal(filtered.from.toISOString(), "2026-11-27T00:00:00.000Z");
  assert.equal(filtered.status, "refunded");
  assert.equal(filtered.page, 2);
});

test("billing operations bounds and validates values before passing filters to Prisma", () => {
  const query = billingOperationsFilter({ mode: ["test"], days: "366", status: "all!", page: "100000" });
  assert.equal(query.days, 30);
  assert.equal(query.mode, "live");
  assert.equal(query.status, "all");
  assert.equal(query.page, 1);
});

test("movement totals separate currencies and distinguish refunds from reversals", () => {
  const rows = summarizeBillingMovements([
    { day: "2026-12-01", currency: "USD", kind: "charge", totalMinor: BigInt(14900) },
    { day: "2026-12-02", currency: "USD", kind: "refund", totalMinor: BigInt(2500) },
    { day: "2026-12-02", currency: "USD", kind: "reversal", totalMinor: BigInt(500) },
    { day: "2026-12-02", currency: "EUR", kind: "refund", totalMinor: BigInt(1200) },
  ]);
  assert.equal(rows[0].currency, "EUR");
  assert.equal(rows[0].net, BigInt(-1200));
  assert.equal(rows[1].collected, BigInt(14900));
  assert.equal(rows[1].refunded, BigInt(2500));
  assert.equal(rows[1].reversed, BigInt(500));
  assert.equal(rows[1].net, BigInt(11900));
  assert.equal(rows[1].byDate.get("2026-12-02")?.out, BigInt(3000));
});

test("billing money preserves minority-unit precision, currency exponent, and negative values", () => {
  assert.equal(formatBillingMoney(BigInt(-3), "USD", "en"), "-$0.03");
  assert.equal(formatBillingMoney(BigInt(1001), "JPY", "en"), "¥1,001");
  assert.equal(formatBillingMoney(BigInt("900719925474099113"), "USD", "en"), "$9,007,199,254,740,991.13");
});

test("checkout conversion uses orders from the same cohort, including orders refunded after payment", () => {
  const { cohort, orderCounts } = summarizeBillingOrders([
    { status: "pending", count: BigInt(3), paid: BigInt(0) },
    { status: "refunded", count: BigInt(1), paid: BigInt(1) },
    { status: "paid", count: BigInt(1), paid: BigInt(1) },
  ]);
  assert.equal(cohort.started, BigInt(5));
  assert.equal(cohort.paid, BigInt(2));
  assert.equal(orderCounts.get("paid"), BigInt(1));
});
