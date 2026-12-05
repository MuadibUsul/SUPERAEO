import assert from "node:assert/strict";
import test from "node:test";

import { selectBillingReturn } from "./billing-return";

const paypal = { id: "cip-123", provider: "paypal", providerOrderId: "paypal-456", status: "pending", mode: "test" } as const;
const owner = { canPurchase: true, paypalConfigured: true, activeMode: "test" } as const;
const success = { order: paypal.id, token: paypal.providerOrderId, result: "success" } as const;

test("only an owner's matching pending PayPal return in the active mode can offer capture", () => {
  assert.equal(selectBillingReturn([paypal], success, owner)?.canCapture, true);
  assert.equal(selectBillingReturn([paypal], { ...success, token: "incorrect" }, owner)?.canCapture, false);
  assert.equal(selectBillingReturn([paypal], { ...success, token: [paypal.providerOrderId] }, owner)?.canCapture, false);
  assert.equal(selectBillingReturn([paypal], success, { ...owner, canPurchase: false })?.canCapture, false);
  assert.equal(selectBillingReturn([paypal], success, { ...owner, paypalConfigured: false })?.canCapture, false);
  assert.equal(selectBillingReturn([paypal], success, { ...owner, activeMode: "live" })?.canCapture, false);
  assert.equal(selectBillingReturn([{ ...paypal, status: "paid" }], success, owner)?.canCapture, false);
  assert.equal(selectBillingReturn([{ ...paypal, provider: "stripe" }], success, owner)?.canCapture, false);
});

test("unrecognized orders and results do not display another organization's information", () => {
  assert.equal(selectBillingReturn([], success, owner), null);
  assert.equal(selectBillingReturn([paypal], { ...success, result: "other" }, owner), null);
  assert.equal(selectBillingReturn([paypal], { ...success, result: "cancelled" }, owner)?.canCapture, false);
});
