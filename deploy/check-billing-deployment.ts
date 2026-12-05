import { isIP } from "node:net";

import { checkoutPrices } from "../src/server/billing/checkout-price";
import { isPayPalCheckoutConfigured } from "../src/server/billing/paypal-checkout";
import type { BillingProvider } from "../src/server/billing/payment-gateway";
import { isStripeCheckoutConfigured } from "../src/server/billing/stripe-checkout";

function publicHttpsOrigin(value: string): string {
  try {
    const url = new URL(value);
    const host = url.hostname;
    if (
      url.protocol === "https:" && !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash &&
      host.includes(".") && !isIP(host) && host !== "your.domain.com" && !/\.(?:localhost|local|test|invalid|example)$/i.test(host)
    ) return url.origin;
  } catch {
    // Print the field name, never the supplied value.
  }
  throw new Error("APP_BASE_URL must be a public HTTPS origin without a path, query, or credentials.");
}

export function readBillingDeployment(expectedPublicOrigin = "") {
  const configuredMode = process.env.BILLING_MODE;
  const mode = configuredMode === "test" || configuredMode === "live" ? configuredMode : null;
  if (configuredMode && !mode) throw new Error("BILLING_MODE must be test, live, or unset.");

  const expected = expectedPublicOrigin ? publicHttpsOrigin(expectedPublicOrigin) : undefined;
  const origin = mode || expected ? publicHttpsOrigin(process.env.APP_BASE_URL ?? "") : undefined;
  if (expected && origin !== expected) throw new Error("Runtime APP_BASE_URL differs from the public image origin.");
  if (!mode) return { mode, origin, stripe: false, paypal: false };

  const present = (key: string) => Boolean(process.env[key]?.trim());
  const stripe = isStripeCheckoutConfigured(mode);
  const paypal = isPayPalCheckoutConfigured(mode);
  const paypalPrefix = mode === "live" ? "PAYPAL_LIVE" : "PAYPAL_TEST";
  if (!stripe && ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"].some(present)) {
    throw new Error(`Complete the Stripe credentials for BILLING_MODE=${mode}.`);
  }
  if (stripe && !checkoutPrices("stripe")) {
    throw new Error("Configure a supported Stripe checkout currency and prices for both paid plans.");
  }
  if (!paypal && ["CLIENT_ID", "CLIENT_SECRET", "WEBHOOK_ID"].some((key) => present(`${paypalPrefix}_${key}`))) {
    throw new Error(`Complete the PayPal credentials for BILLING_MODE=${mode}.`);
  }
  if (!stripe && !paypal) throw new Error(`Configure a payment provider for BILLING_MODE=${mode}.`);

  return { mode, origin, stripe, paypal };
}

export async function probeBillingCallback(origin: string, provider: BillingProvider, send: typeof fetch = fetch) {
  const response = await send(new URL(`/api/billing/webhooks/${provider}`, origin), {
    redirect: "error",
    cache: "no-store",
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  const body = response?.ok ? await response.json().catch(() => null) : null;
  if (body?.provider !== provider || body.ready !== true) {
    throw new Error(`The public billing callback for ${provider} did not report readiness.`);
  }
}

async function main() {
  const expected = Buffer.from(process.env.EXPECTED_APP_BASE_URL_B64 ?? "", "base64").toString("utf8");
  const { mode, origin, stripe, paypal } = readBillingDeployment(expected);
  if (!mode) {
    console.log("Billing is disabled for this deployment.");
    return;
  }
  console.log(`Billing deployment configuration is valid (${mode}: ${[stripe && "Stripe", paypal && "PayPal"].filter(Boolean).join(", ")}).`);
  if (origin && process.argv.includes("--probe-callbacks")) {
    if (stripe) await probeBillingCallback(origin, "stripe");
    if (paypal) await probeBillingCallback(origin, "paypal");
    console.log("The configured public billing callbacks report readiness.");
  }
}

if (typeof require === "function" && require.main === module) {
  void main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Billing deployment validation failed.");
    process.exitCode = 1;
  });
}
