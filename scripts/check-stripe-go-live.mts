import "dotenv/config";

import { getPublicOrigin } from "../src/lib/public-discovery";
import { checkoutPrices } from "../src/server/billing/checkout-price";

const mode = process.env.BILLING_MODE;
const key = process.env.STRIPE_SECRET_KEY?.trim() ?? "";
const expectedAccount = process.env.STRIPE_EXPECTED_ACCOUNT_ID?.trim();
const origin = getPublicOrigin();
const price = checkoutPrices("stripe");
const checkCallback = process.argv.includes("--check-callback");
const issues: string[] = [];
const stripeEvents = [
  "checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.async_payment_failed",
  "checkout.session.expired", "charge.succeeded", "charge.refunded", "charge.dispute.closed",
  "refund.created", "refund.updated", "refund.failed",
];
type Json = Record<string, unknown>;
const record = (value: unknown): Json | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? value as Json : undefined;

async function stripe(path: string): Promise<Json> {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    headers: { Authorization: `Bearer ${key}`, "Stripe-Version": "2026-11-18.endive" },
    redirect: "error", signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Stripe ${path.split("?")[0]} returned HTTP ${response.status}. Check the key's account and read permissions.`);
  const body = record(await response.json());
  if (!body) throw new Error("Stripe returned an unexpected response.");
  return body;
}

function checkWallet(name: "alipay" | "wechat_pay", config: Json | undefined) {
  const method = record(config?.[name]);
  const enabled = config?.active === true && config.livemode === (mode === "live") &&
    method?.available === true && record(method.display_preference)?.value === "on";
  if (!enabled) issues.push(`Stripe has not made ${name} available and enabled in the selected payment configuration.`);
  return enabled;
}

async function main() {
  if (mode !== "test" && mode !== "live") issues.push("Set BILLING_MODE to test or live.");
  if (!/^(sk|rk)_(test|live)_[a-zA-Z0-9]+$/.test(key) || !key.includes(`_${mode}_`)) {
    issues.push("Set STRIPE_SECRET_KEY for the selected mode.");
  }
  if (!origin || (mode === "live" && origin.protocol !== "https:")) issues.push("Set APP_BASE_URL to the checkout return origin. Live checkout requires HTTPS.");
  if (!process.env.STRIPE_WEBHOOK_SECRET?.trim().startsWith("whsec_")) issues.push("Set the signing secret for this endpoint in STRIPE_WEBHOOK_SECRET.");
  if (!price) issues.push("Set a supported Stripe quote. CNY requires both merchant-approved prices in fen.");
  if (mode === "live" && !/^acct_[a-zA-Z0-9]+$/.test(expectedAccount ?? "")) {
    issues.push("Set STRIPE_EXPECTED_ACCOUNT_ID to the approved live Stripe account ID.");
  }
  if (issues.length) return;

  const [account, configurations] = await Promise.all([
    stripe("account"),
    stripe("payment_method_configurations?limit=100"),
  ]);
  if (expectedAccount && account.id !== expectedAccount) issues.push("The key belongs to a different Stripe account.");
  if (mode === "live" && account.charges_enabled !== true) issues.push("The Stripe account has not enabled live charges.");
  const country = typeof account.country === "string" ? account.country : "unknown";
  if (price?.currency === "USD" && country !== "US") {
    issues.push("Stripe's published WeChat Pay currency mapping lists USD for US accounts. Confirm an approved exception or use the configured CNY quote.");
  }
  const configs = Array.isArray(configurations.data) ? configurations.data.map(record) : [];
  const activeDefault = configs.find((item) => item?.is_default === true && item.active === true);
  const wallets = {
    alipay: checkWallet("alipay", mode === "test" && process.env.STRIPE_TEST_ALIPAY_CONFIGURATION
      ? configs.find((item) => item?.id === process.env.STRIPE_TEST_ALIPAY_CONFIGURATION) : activeDefault),
    wechat_pay: checkWallet("wechat_pay", mode === "test" && process.env.STRIPE_TEST_WECHAT_PAY_CONFIGURATION
      ? configs.find((item) => item?.id === process.env.STRIPE_TEST_WECHAT_PAY_CONFIGURATION) : activeDefault),
  };
  console.log(JSON.stringify({ mode, country, currency: price?.currency, wallets }));

  if (checkCallback && origin) {
    const expected = new URL("/api/billing/webhooks/stripe", origin);
    if (mode === "live") {
      const endpoints = await stripe("webhook_endpoints?limit=100");
      const endpoint = Array.isArray(endpoints.data)
        ? endpoints.data.map(record).find((item) => item?.url === expected.href && item.status === "enabled" && item.livemode === true)
        : undefined;
      const subscriptions = endpoint?.enabled_events;
      if (!Array.isArray(subscriptions) || !stripeEvents.every((event) => subscriptions.includes(event))) {
        issues.push("Register and enable the live Stripe snapshot endpoint with all billing events.");
      }
      if (endpoint && endpoint.api_version !== "2026-11-18.endive") issues.push("The live snapshot endpoint uses a different Stripe API version.");
    }
    const probe = await fetch(expected, { redirect: "error", signal: AbortSignal.timeout(12_000) });
    if (!probe.ok || record(await probe.json())?.ready !== true) issues.push("The application's Stripe webhook readiness probe failed.");
  }
}

try {
  await main();
} catch (error) {
  issues.push(error instanceof Error ? error.message : "Stripe preflight failed.");
}
for (const issue of issues) console.error(issue);
if (issues.length) process.exitCode = 1;
