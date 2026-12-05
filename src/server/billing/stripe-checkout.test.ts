import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { after, before, test } from "node:test";

import {
  createStripeCheckout, getStripeTestWallets, isStripeCheckoutConfigured, StripeRefundReconciliationError,
  StripeWebhookAuthenticationError, verifyStripeWebhook,
} from "./stripe-checkout";

const testKey = "sk_test_fixture";
const webhookSecret = "whsec_fixture";
const timestamp = 1796284800;
const now = timestamp * 1000;
const oldKey = process.env.STRIPE_SECRET_KEY;
const oldWebhook = process.env.STRIPE_WEBHOOK_SECRET;
const oldAlipay = process.env.STRIPE_TEST_ALIPAY_CONFIGURATION;
const oldWeChat = process.env.STRIPE_TEST_WECHAT_PAY_CONFIGURATION;

before(() => {
  process.env.STRIPE_SECRET_KEY = testKey;
  process.env.STRIPE_WEBHOOK_SECRET = webhookSecret;
  process.env.STRIPE_TEST_ALIPAY_CONFIGURATION = "pmc_AlipayFixture";
  process.env.STRIPE_TEST_WECHAT_PAY_CONFIGURATION = "pmc_WeChatFixture";
});

after(() => {
  if (oldKey === undefined) delete process.env.STRIPE_SECRET_KEY;
  else process.env.STRIPE_SECRET_KEY = oldKey;
  if (oldWebhook === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
  else process.env.STRIPE_WEBHOOK_SECRET = oldWebhook;
  if (oldAlipay === undefined) delete process.env.STRIPE_TEST_ALIPAY_CONFIGURATION;
  else process.env.STRIPE_TEST_ALIPAY_CONFIGURATION = oldAlipay;
  if (oldWeChat === undefined) delete process.env.STRIPE_TEST_WECHAT_PAY_CONFIGURATION;
  else process.env.STRIPE_TEST_WECHAT_PAY_CONFIGURATION = oldWeChat;
});

function signature(body: string, time = timestamp) {
  const digest = createHmac("sha256", webhookSecret).update(`${time}.${body}`).digest("hex");
  return `t=${time},v1=${digest}`;
}

function event(type: string, object: Record<string, unknown>, livemode = false) {
  return JSON.stringify({ id: "evt_fixture", type, livemode, created: timestamp, data: { object } });
}

const paidCheckout = {
  object: "checkout.session",
  id: "cs_test_succeeded",
  mode: "payment",
  client_reference_id: "order-fixture",
  metadata: { cip_order_id: "order-fixture" },
  payment_status: "paid",
  payment_intent: "pi_succeeded",
  amount_total: 14900,
  currency: "usd",
};

const capturedCharge = {
  object: "charge", id: "ch_fixture", captured: true, paid: true, status: "succeeded", amount_captured: 14900,
  amount_refunded: 14900, currency: "usd", metadata: { cip_order_id: "order-fixture" }, payment_intent: "pi_succeeded",
  payment_method_details: { type: "card", card: { wallet: { type: "apple_pay" } } },
};

function refund(id: string, status: string, amount: number) {
  return { object: "refund", id, status, amount, currency: "usd", charge: "ch_fixture", payment_intent: "pi_succeeded" };
}

test("Stripe creates a fixed USD Checkout with dynamic methods and a stable retry key", async () => {
  assert.equal(isStripeCheckoutConfigured("test"), true);
  assert.equal(isStripeCheckoutConfigured("live"), false);
  const hosted = await createStripeCheckout({
    orderId: "order-fixture",
    title: "CIP Pro 30 days",
    amountMinor: 14900,
    currency: "USD",
    successUrl: "https://app.example.com/return",
    cancelUrl: "https://app.example.com/cancel",
    mode: "test",
  }, async (target, options) => {
    assert.equal(String(target), "https://api.stripe.com/v1/checkout/sessions");
    const headers = new Headers(options?.headers);
    assert.equal(headers.get("Authorization"), `Bearer ${testKey}`);
    assert.equal(headers.get("Idempotency-Key"), "cip-checkout-order-fixture");
    assert.ok(headers.get("Stripe-Version"));
    const params = new URLSearchParams(String(options?.body));
    assert.equal(params.get("mode"), "payment");
    assert.equal(params.get("adaptive_pricing[enabled]"), "false");
    assert.equal(params.get("line_items[0][price_data][unit_amount]"), "14900");
    assert.equal(params.get("line_items[0][price_data][currency]"), "usd");
    assert.equal(params.get("payment_method_options[wechat_pay][client]"), "web");
    assert.equal(params.has("payment_method_types[0]"), false);
    assert.equal(params.has("payment_method_configuration"), false);
    assert.equal(params.get("metadata[cip_order_id]"), "order-fixture");
    assert.equal(params.get("payment_intent_data[metadata][cip_order_id]"), "order-fixture");
    return Response.json({ id: "cs_test_fixture", url: "https://checkout.stripe.com/c/pay/cs_test_fixture", livemode: false });
  });
  assert.deepEqual(hosted, {
    providerOrderId: "cs_test_fixture",
    checkoutUrl: "https://checkout.stripe.com/c/pay/cs_test_fixture",
  });
});

test("Stripe supports CNY and uses the wallet-specific configuration only for sandbox checkouts", async () => {
  const input = {
    orderId: "order-fixture", title: "CIP Pro · 30 days", amountMinor: 99900, currency: "CNY",
    successUrl: "https://app.example.com/return", cancelUrl: "https://app.example.com/cancel",
  } as const;
  assert.deepEqual(getStripeTestWallets(), ["alipay", "wechat_pay"]);
  for (const [testWallet, configuration] of [["alipay", "pmc_AlipayFixture"], ["wechat_pay", "pmc_WeChatFixture"]] as const) {
    await createStripeCheckout({ ...input, mode: "test", testWallet }, async (_target, options) => {
      const params = new URLSearchParams(String(options?.body));
      assert.equal(params.get("line_items[0][price_data][currency]"), "cny");
      assert.equal(params.get("line_items[0][price_data][unit_amount]"), "99900");
      assert.equal(params.get("payment_method_configuration"), configuration);
      assert.equal(params.has("payment_method_types[0]"), false);
      assert.equal(params.get("payment_method_options[wechat_pay][client]"), testWallet === "wechat_pay" ? "web" : null);
      return Response.json({ id: "cs_test_fixture", url: "https://checkout.stripe.com/c/pay/cs_test_fixture", livemode: false });
    });
  }
  process.env.STRIPE_SECRET_KEY = "sk_live_fixture";
  try {
    assert.deepEqual(getStripeTestWallets(), []);
    await assert.rejects(createStripeCheckout({ ...input, mode: "live", testWallet: "alipay" }, async () => {
      assert.fail("live wallet forcing must never reach Stripe");
    }), /test mode/);
  } finally {
    process.env.STRIPE_SECRET_KEY = testKey;
  }
  process.env.STRIPE_TEST_ALIPAY_CONFIGURATION = "invalid";
  try {
    assert.deepEqual(getStripeTestWallets(), ["wechat_pay"]);
    await assert.rejects(createStripeCheckout({ ...input, mode: "test", testWallet: "alipay" }, async () => {
      assert.fail("an unconfigured wallet must never reach Stripe");
    }), /not configured/);
  } finally {
    process.env.STRIPE_TEST_ALIPAY_CONFIGURATION = "pmc_AlipayFixture";
  }
});

test("Stripe requires raw-body verification, timestamp freshness and matching live mode", async () => {
  const body = event("checkout.session.completed", paidCheckout);
  await assert.rejects(verifyStripeWebhook(body + "\n", signature(body), "test", now), StripeWebhookAuthenticationError);
  await assert.rejects(verifyStripeWebhook(body, signature(body, timestamp - 301), "test", now), StripeWebhookAuthenticationError);
  await assert.rejects(verifyStripeWebhook(body, signature(body, timestamp + 301), "test", now), StripeWebhookAuthenticationError);
  const foreignMode = event("checkout.session.completed", paidCheckout, true);
  await assert.rejects(verifyStripeWebhook(foreignMode, signature(foreignMode), "test", now), StripeWebhookAuthenticationError);
  assert.equal((await verifyStripeWebhook(body, `${signature(body)},v1=${"0".repeat(64)}`, "test", now))?.kind, "paid");
});

test("Stripe distinguishes immediate payment, payment processing and delayed settlement", async () => {
  const paid = event("checkout.session.completed", paidCheckout);
  assert.deepEqual(await verifyStripeWebhook(paid, signature(paid), "test", now), {
    id: "evt_fixture", kind: "paid", mode: "test", occurredAt: new Date(now), orderId: "order-fixture",
    providerOrderId: "cs_test_succeeded", paymentId: "pi_succeeded", currency: "USD", amountMinor: 14900,
  });
  const pending = event("checkout.session.completed", { ...paidCheckout, payment_status: "unpaid" });
  assert.equal((await verifyStripeWebhook(pending, signature(pending), "test", now))?.kind, "approved");
  const delayed = event("checkout.session.async_payment_succeeded", paidCheckout);
  assert.equal((await verifyStripeWebhook(delayed, signature(delayed), "test", now))?.kind, "paid");
  const declined = event("checkout.session.async_payment_failed", { ...paidCheckout, payment_status: "unpaid" });
  assert.equal((await verifyStripeWebhook(declined, signature(declined), "test", now))?.kind, "failed");
  const incomplete = event("checkout.session.completed", { ...paidCheckout, payment_intent: null });
  await assert.rejects(verifyStripeWebhook(incomplete, signature(incomplete), "test", now));
});

test("Stripe uses authoritative tender data and reconciles only succeeded refunds across pages", async () => {
  const settled = event("charge.succeeded", capturedCharge);
  assert.equal((await verifyStripeWebhook(settled, signature(settled), "test", now))?.paymentMethod, "apple_pay");
  const refunded = event("charge.refunded", capturedCharge);
  let requests = 0;
  const reconciled = await verifyStripeWebhook(refunded, signature(refunded), "test", now, async (target, options) => {
    const url = new URL(String(target));
    assert.equal(url.origin + url.pathname, "https://api.stripe.com/v1/refunds");
    assert.equal(url.searchParams.get("charge"), "ch_fixture");
    assert.equal(new Headers(options?.headers).get("Authorization"), `Bearer ${testKey}`);
    assert.equal(options?.redirect, "error");
    requests++;
    if (!url.searchParams.has("starting_after")) {
      return Response.json({ object: "list", has_more: true, data: [
        refund("re_pending", "pending", 8000), refund("re_first", "succeeded", 2400),
      ] });
    }
    assert.equal(url.searchParams.get("starting_after"), "re_first");
    return Response.json({ object: "list", has_more: false, data: [
      refund("re_failed", "failed", 3000), refund("re_second", "succeeded", 1500),
    ] });
  });
  assert.equal(requests, 2);
  assert.deepEqual(reconciled, {
    id: "evt_fixture", kind: "refund", mode: "test", occurredAt: new Date(now), orderId: "order-fixture",
    paymentId: "pi_succeeded", currency: "USD", amountMinor: 3900, paymentMethod: "apple_pay",
  });
  const foreign = event("charge.succeeded", { ...capturedCharge, metadata: {} });
  assert.equal(await verifyStripeWebhook(foreign, signature(foreign), "test", now), null);
});

test("direct Stripe refund events resolve the owned charge and wait for the actual refund settlement", async () => {
  const pending = refund("re_async", "pending", 14900);
  const updated = refund("re_async", "succeeded", 14900);
  const failed = refund("re_async", "failed", 14900);
  let paths: string[] = [];
  for (const [type, value, amountMinor] of [
    ["refund.created", pending, null], ["refund.updated", updated, 14900], ["refund.failed", failed, null],
  ] as const) {
    const body = event(type, value);
    paths = [];
    const reconciliation = await verifyStripeWebhook(body, signature(body), "test", now, async (target) => {
      const url = new URL(String(target));
      paths.push(url.pathname);
      if (url.pathname === "/v1/charges/ch_fixture") return Response.json(capturedCharge);
      assert.equal(url.searchParams.get("charge"), "ch_fixture");
      return Response.json({ object: "list", has_more: false, data: [value] });
    });
    assert.deepEqual(paths, ["/v1/charges/ch_fixture", "/v1/refunds"]);
    assert.equal(reconciliation?.orderId ?? null, amountMinor ? "order-fixture" : null);
    assert.equal(reconciliation?.amountMinor ?? null, amountMinor);
  }
});

test("Stripe refund provider errors, inconsistent receipts and stale successful snapshots retry", async () => {
  const updated = refund("re_async", "succeeded", 14900);
  const body = event("refund.updated", updated);
  const get = (target: RequestInfo | URL, list: unknown) => new URL(String(target)).pathname === "/v1/charges/ch_fixture"
    ? Response.json(capturedCharge)
    : Response.json({ object: "list", has_more: false, data: list });
  await assert.rejects(verifyStripeWebhook(body, signature(body), "test", now, async () => new Response(null, { status: 503 })),
    StripeRefundReconciliationError);
  await assert.rejects(verifyStripeWebhook(body, signature(body), "test", now, async (target) =>
    get(target, [{ ...updated, payment_intent: "pi_foreign" }])), StripeRefundReconciliationError);
  await assert.rejects(verifyStripeWebhook(body, signature(body), "test", now, async (target) =>
    get(target, [{ ...updated, status: "pending" }])), StripeRefundReconciliationError);
  await assert.rejects(verifyStripeWebhook(body, signature(body), "test", now, async (target) =>
    get(target, [{ ...updated, currency: "eur" }])), StripeRefundReconciliationError);
  await assert.rejects(verifyStripeWebhook(body, signature(body) + "bad", "test", now, async () => {
    assert.fail("unauthenticated requests must never reach Stripe");
  }), StripeWebhookAuthenticationError);
});

test("Stripe never books a partial aggregate when refund pagination fails to finish", async () => {
  const body = event("charge.refunded", capturedCharge);
  let pages = 0;
  await assert.rejects(verifyStripeWebhook(body, signature(body), "test", now, async () => {
    pages++;
    return Response.json({ object: "list", has_more: true, data: [refund(`re_${pages}`, "succeeded", 1)] });
  }), StripeRefundReconciliationError);
  assert.equal(pages, 8);
});

test("a lost Stripe dispute records the actual disputed amount while preliminary or won disputes are ignored", async () => {
  const dispute = { object: "dispute", status: "lost", payment_intent: "pi_succeeded", amount: 2400, currency: "usd" };
  const lost = event("charge.dispute.closed", dispute);
  assert.deepEqual(await verifyStripeWebhook(lost, signature(lost), "test", now), {
    id: "evt_fixture", kind: "reversed", mode: "test", occurredAt: new Date(now),
    paymentId: "pi_succeeded", currency: "USD", amountMinor: 2400,
  });
  const pending = event("charge.dispute.funds_withdrawn", { ...dispute, status: "under_review" });
  assert.equal(await verifyStripeWebhook(pending, signature(pending), "test", now), null);
  const won = event("charge.dispute.closed", { ...dispute, status: "won" });
  assert.equal(await verifyStripeWebhook(won, signature(won), "test", now), null);
});
