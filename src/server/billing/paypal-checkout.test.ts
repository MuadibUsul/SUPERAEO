import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import {
  capturePayPalCheckout,
  createPayPalCheckout,
  isPayPalCheckoutConfigured,
  PayPalWebhookAuthenticationError,
  verifyPayPalWebhook,
} from "./paypal-checkout";

process.env.PAYPAL_TEST_CLIENT_ID = "fake-client";
process.env.PAYPAL_TEST_CLIENT_SECRET = "fake-secret";
process.env.PAYPAL_TEST_WEBHOOK_ID = "fake-webhook";

const providerOrderId = "9AP12345";
const captureId = "7CAP12345";
const orderId = "cip-order-abc";
const time = "2026-12-03T07:00:00.000Z";
const sandbox = "https://api-m.sandbox.paypal.com";
const input = {
  orderId,
  title: "CIP Pro",
  amountMinor: 14_900,
  currency: "USD",
  successUrl: "https://cip.example.com/return",
  cancelUrl: "https://cip.example.com/cancel",
  mode: "test",
} as const;

function mockPayPal(t: TestContext, requests: (path: string, init: RequestInit) => Response) {
  return t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(new URL(url).origin, sandbox, "test mode uses only the sandbox API origin");
    assert.equal(init.redirect, "error");
    const path = new URL(url).pathname;
    const headers = new Headers(init.headers);
    if (path === "/v1/oauth2/token") {
      assert.match(headers.get("Authorization") ?? "", /^Basic /);
      return Response.json({ access_token: "test-access-token", expires_in: 3600 });
    }
    assert.equal(headers.get("Authorization"), "Bearer test-access-token");
    return requests(path, init);
  });
}

test("creates a fixed-amount sandbox checkout carrying the order reference", async (t) => {
  assert.equal(isPayPalCheckoutConfigured("test"), true);
  const checkoutUrl = `https://www.sandbox.paypal.com/checkoutnow?token=${providerOrderId}`;
  const idempotencyKeys = new Set<string>();
  mockPayPal(t, (path, init) => {
    assert.equal(path, "/v2/checkout/orders");
    assert.equal(init.method, "POST");
    const key = new Headers(init.headers).get("PayPal-Request-Id");
    assert.ok(key);
    idempotencyKeys.add(key);
    const body = JSON.parse(String(init.body));
    assert.equal(body.intent, "CAPTURE");
    assert.deepEqual(body.purchase_units[0].amount, { currency_code: "USD", value: "149.00" });
    assert.equal(body.purchase_units[0].custom_id, orderId);
    assert.equal(body.purchase_units[0].reference_id, orderId);
    assert.equal(body.payment_source.paypal.experience_context.return_url, input.successUrl);
    assert.equal(body.payment_source.paypal.experience_context.shipping_preference, "NO_SHIPPING");
    return Response.json({ id: providerOrderId, links: [{ href: checkoutUrl, rel: "payer-action" }] });
  });
  assert.deepEqual(await createPayPalCheckout(input), { providerOrderId, checkoutUrl });
  assert.deepEqual(await createPayPalCheckout(input), { providerOrderId, checkoutUrl });
  assert.equal(idempotencyKeys.size, 1);
});

test("rejects approval URLs with the wrong environment, origin, or order", async (t) => {
  let checkoutUrl: string;
  mockPayPal(t, () => Response.json({ id: providerOrderId, links: [{ href: checkoutUrl, rel: "approve" }] }));
  for (checkoutUrl of [
    `https://www.paypal.com/checkoutnow?token=${providerOrderId}`,
    `https://www.sandbox.paypal.com.evil.example/checkoutnow?token=${providerOrderId}`,
    "https://www.sandbox.paypal.com/checkoutnow?token=ANOTHERORDER",
  ]) {
    await assert.rejects(createPayPalCheckout(input), /approval URL/i);
  }
});

function orderResponse(reference = orderId, status = "COMPLETED") {
  return {
    id: providerOrderId,
    status: "COMPLETED",
    purchase_units: [{
      reference_id: reference,
      custom_id: reference,
      payments: { captures: [{ id: captureId, status, create_time: time, amount: { currency_code: "USD", value: "149.00" } }] },
    }],
  };
}

test("replays an already-captured order and validates the local reference", async (t) => {
  let order = orderResponse();
  mockPayPal(t, (path, init) => {
    if (path.endsWith("/capture")) {
      assert.ok(new Headers(init.headers).get("PayPal-Request-Id"));
      return Response.json({ details: [{ issue: "ORDER_ALREADY_CAPTURED" }] }, { status: 422 });
    }
    assert.equal(path, `/v2/checkout/orders/${providerOrderId}`);
    assert.equal(init.method, "GET");
    return Response.json(order);
  });
  const request = { orderId, providerOrderId, mode: "test" } as const;
  const paid = await capturePayPalCheckout(request);
  assert.equal(paid?.kind, "paid");
  assert.equal(paid?.paymentId, captureId);
  assert.equal(paid?.providerOrderId, providerOrderId);
  assert.equal(paid?.amountMinor, 14_900);
  order = orderResponse("different-order");
  await assert.rejects(capturePayPalCheckout(request), /reference/i);
  order = orderResponse(orderId, "PENDING");
  assert.equal(await capturePayPalCheckout(request), null);
});

const signedHeaders = new Headers({
  "paypal-auth-algo": "SHA256withRSA",
  "paypal-cert-url": "https://api-m.sandbox.paypal.com/v1/notifications/certs/CERT",
  "paypal-transmission-id": "some-transmission",
  "paypal-transmission-sig": "test-signature",
  "paypal-transmission-time": time,
});
function webhook(event_type: string, resource: Record<string, unknown>) {
  return JSON.stringify({ id: "WH-example", create_time: time, event_type, resource });
}

test("accepts a paid webhook only after remote verification succeeds", async (t) => {
  let verified = false;
  const mock = mockPayPal(t, (path, init) => {
    assert.equal(path, "/v1/notifications/verify-webhook-signature");
    const data = JSON.parse(String(init.body));
    assert.equal(data.webhook_id, "fake-webhook");
    assert.equal(data.transmission_sig, "test-signature");
    assert.equal(data.webhook_event.event_type, "PAYMENT.CAPTURE.COMPLETED");
    return Response.json({ verification_status: verified ? "SUCCESS" : "FAILURE" });
  });
  const payload = webhook("PAYMENT.CAPTURE.COMPLETED", {
    id: captureId,
    status: "COMPLETED",
    custom_id: orderId,
    amount: { value: "149.00", currency_code: "USD" },
    supplementary_data: { related_ids: { order_id: providerOrderId } },
  });
  await assert.rejects(verifyPayPalWebhook(payload, new Headers(), "test"), PayPalWebhookAuthenticationError);
  assert.equal(mock.mock.callCount(), 0);
  await assert.rejects(verifyPayPalWebhook(payload, signedHeaders, "test"), PayPalWebhookAuthenticationError);
  verified = true;
  assert.deepEqual(await verifyPayPalWebhook(payload, signedHeaders, "test"), {
    id: "WH-example", kind: "paid", mode: "test", occurredAt: new Date(time),
    orderId, providerOrderId, paymentId: captureId, amountMinor: 14_900, currency: "USD", paymentMethod: "paypal",
  });
});

test("tracks the individual settled refund and follows no supplied URL", async (t) => {
  mockPayPal(t, (path) => {
    if (path === "/v1/notifications/verify-webhook-signature") {
      return Response.json({ verification_status: "SUCCESS" });
    }
    assert.equal(path, "/v2/payments/refunds/REFUND12345");
    return Response.json({
      id: "REFUND12345", status: "COMPLETED", amount: { value: "8.50", currency_code: "USD" },
      seller_payable_breakdown: { total_refunded_amount: { value: "20.00", currency_code: "USD" } },
      links: [{ rel: "up", href: `https://api-m.sandbox.paypal.com/v2/payments/captures/${captureId}` }],
    });
  });
  const payload = webhook("PAYMENT.CAPTURE.REFUNDED", {
    id: "REFUND12345", status: "COMPLETED", amount: { value: "8.50", currency_code: "USD" },
    links: [{ rel: "self", href: "https://unsafe.example/api" }],
  });
  const outcome = await verifyPayPalWebhook(payload, signedHeaders, "test");
  assert.equal(outcome?.kind, "refund");
  assert.equal(outcome?.paymentId, captureId);
  assert.equal(outcome?.amountMinor, 850);
  assert.equal(outcome?.refundId, "REFUND12345");
  assert.equal(await verifyPayPalWebhook(webhook("PAYMENT.CAPTURE.REFUNDED", {
    id: "REFUND12346", status: "PENDING", amount: { value: "8.50", currency_code: "USD" },
  }), signedHeaders, "test"), null);
});

test("maps an approved checkout and a reversed capture using signed references", async (t) => {
  mockPayPal(t, (path) => {
    assert.equal(path, "/v1/notifications/verify-webhook-signature");
    return Response.json({ verification_status: "SUCCESS" });
  });
  const approved = await verifyPayPalWebhook(webhook("CHECKOUT.ORDER.APPROVED", {
    id: providerOrderId, purchase_units: [{ reference_id: orderId }],
  }), signedHeaders, "test");
  assert.equal(approved?.kind, "approved");
  assert.equal(approved?.orderId, orderId);
  assert.equal(approved?.providerOrderId, providerOrderId);
  const reversed = await verifyPayPalWebhook(webhook("PAYMENT.CAPTURE.REVERSED", {
    id: captureId, supplementary_data: { related_ids: { order_id: providerOrderId } },
  }), signedHeaders, "test");
  assert.equal(reversed?.kind, "reversed");
  assert.equal(reversed?.paymentId, captureId);
  assert.equal(reversed?.providerOrderId, providerOrderId);
});
