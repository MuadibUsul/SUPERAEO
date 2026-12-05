import assert from "node:assert/strict";
import test from "node:test";

import { checkoutPrices } from "./checkout-price";

test("Stripe CNY requires explicit merchant-approved fen prices for both plans", () => {
  assert.equal(checkoutPrices("stripe", { STRIPE_CHECKOUT_CURRENCY: "CNY" }), null);
  assert.equal(checkoutPrices("stripe", {
    STRIPE_CHECKOUT_CURRENCY: "CNY", STRIPE_CNY_PRO_PRICE_MINOR: "100.50", STRIPE_CNY_SCALE_PRICE_MINOR: "20000",
  }), null);
  assert.deepEqual(checkoutPrices("stripe", {
    STRIPE_CHECKOUT_CURRENCY: "cny", STRIPE_CNY_PRO_PRICE_MINOR: "12900", STRIPE_CNY_SCALE_PRICE_MINOR: "39900",
  }), { currency: "CNY", amounts: { pro: 12900, scale: 39900 } });
});

test("PayPal and the default Stripe currency use the existing USD plan quote", () => {
  const expected = { currency: "USD", amounts: { pro: 14900, scale: 59900 } };
  assert.deepEqual(checkoutPrices("stripe", {}), expected);
  assert.deepEqual(checkoutPrices("paypal", { STRIPE_CHECKOUT_CURRENCY: "CNY" }), expected);
  assert.equal(checkoutPrices("stripe", { STRIPE_CHECKOUT_CURRENCY: "EUR" }), null);
});
