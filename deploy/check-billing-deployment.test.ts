import assert from "node:assert/strict";
import test from "node:test";

import { readBillingDeployment, probeBillingCallback } from "./check-billing-deployment";

const envKeys = [
  "APP_BASE_URL", "BILLING_MODE", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET",
  "STRIPE_CHECKOUT_CURRENCY", "STRIPE_CNY_PRO_PRICE_MINOR", "STRIPE_CNY_SCALE_PRICE_MINOR",
  "PAYPAL_TEST_CLIENT_ID", "PAYPAL_TEST_CLIENT_SECRET", "PAYPAL_TEST_WEBHOOK_ID",
  "PAYPAL_LIVE_CLIENT_ID", "PAYPAL_LIVE_CLIENT_SECRET", "PAYPAL_LIVE_WEBHOOK_ID",
];

function withConfig(values: Record<string, string>, run: () => void) {
  const previous = envKeys.map((key) => [key, process.env[key]] as const);
  try {
    for (const key of envKeys) {
      delete process.env[key];
      if (values[key] !== undefined) process.env[key] = values[key];
    }
    run();
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("existing deployments can keep billing disabled", () => {
  withConfig({}, () => assert.equal(readBillingDeployment().mode, null));
});

test("a sandbox deployment can use PayPal without Stripe or live PayPal keys", () => {
  withConfig({
    APP_BASE_URL: "https://checkout.example.com",
    BILLING_MODE: "test",
    PAYPAL_TEST_CLIENT_ID: "sandbox-client",
    PAYPAL_TEST_CLIENT_SECRET: "sandbox-secret",
    PAYPAL_TEST_WEBHOOK_ID: "sandbox-webhook",
  }, () => assert.deepEqual(readBillingDeployment(), {
    mode: "test",
    origin: "https://checkout.example.com",
    stripe: false,
    paypal: true,
  }));
});

test("workflow preflight rejects Stripe keys from the wrong payment mode without echoing secrets", () => {
  withConfig({
    APP_BASE_URL: "https://checkout.example.com",
    BILLING_MODE: "live",
    STRIPE_SECRET_KEY: "sk_test_fixture456",
    STRIPE_WEBHOOK_SECRET: "whsec_fixture",
  }, () => assert.throws(() => readBillingDeployment(), {
    message: "Complete the Stripe credentials for BILLING_MODE=live.",
  }));
});

test("public deployment gates a loopback origin and a mismatched build origin", () => {
  withConfig({ APP_BASE_URL: "http://127.0.0.1:3126", BILLING_MODE: "test" }, () => {
    assert.throws(() => readBillingDeployment(), /APP_BASE_URL must be a public HTTPS origin/);
  });
  withConfig({ APP_BASE_URL: "https://checkout.example.com" }, () => {
    assert.throws(() => readBillingDeployment("https://old.example.com"), /differs from the public image origin/);
  });
});

test("Stripe deploys only with valid checkout pricing for both paid plans", () => {
  const config = {
    APP_BASE_URL: "https://checkout.example.com",
    BILLING_MODE: "test",
    STRIPE_SECRET_KEY: "sk_test_fixture456",
    STRIPE_WEBHOOK_SECRET: "whsec_fixture",
    STRIPE_CHECKOUT_CURRENCY: "CNY",
    STRIPE_CNY_PRO_PRICE_MINOR: "14900",
  };
  withConfig(config, () => assert.throws(() => readBillingDeployment(), /prices for both paid plans/));
  withConfig({ ...config, STRIPE_CNY_SCALE_PRICE_MINOR: "59900" }, () => assert.equal(readBillingDeployment().stripe, true));
});

test("external callback probe checks the exact public URL and rejects false-positive health responses", async () => {
  let called = 0;
  const send: typeof fetch = async (input, init) => {
    called += 1;
    assert.equal(String(input), "https://checkout.example.com/api/billing/webhooks/stripe");
    assert.equal(init?.redirect, "error");
    return Response.json(called === 1 ? { provider: "stripe", ready: true } : { ready: true });
  };
  await probeBillingCallback("https://checkout.example.com", "stripe", send);
  await assert.rejects(() => probeBillingCallback("https://checkout.example.com", "stripe", send), /did not report readiness/);
  await probeBillingCallback("https://checkout.example.com", "paypal", async (input) => {
    assert.equal(String(input), "https://checkout.example.com/api/billing/webhooks/paypal");
    return Response.json({ provider: "paypal", ready: true });
  });
});
