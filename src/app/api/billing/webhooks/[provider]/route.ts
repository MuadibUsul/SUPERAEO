import { NextResponse } from "next/server";

import { captureBillingPayPal, checkoutAvailability, getBillingMode, settleBillingEvent } from "@/server/billing/checkout-service";
import { isPayPalCheckoutConfigured, PayPalWebhookAuthenticationError, verifyPayPalWebhook } from "@/server/billing/paypal-checkout";
import { PaymentMismatch } from "@/server/billing/payment-policy";
import { isStripeCheckoutConfigured, StripeWebhookAuthenticationError, verifyStripeWebhook } from "@/server/billing/stripe-checkout";
import { withApiTrace } from "@/server/observability/api-wrapper";

type Context = { params: Promise<{ provider: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { provider } = await params;
  if (provider !== "stripe" && provider !== "paypal") return NextResponse.json({ error: "Unknown payment provider." }, { status: 404 });
  const ready = checkoutAvailability().providers[provider];
  return NextResponse.json({ provider, ready }, { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}

async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
  let length = 0;
  let raw = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return raw + decoder.decode();
      length += value.byteLength;
      if (length > 262_144) {
        await reader.cancel();
        return null;
      }
      raw += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

// Payment providers authenticate with their signed webhooks, without a browser session.
export const POST = withApiTrace<Context>({ subsystem: "billing", operation: "payments.webhook" }, async function POST(request, context) {
  const { provider } = await context.params;
  if (provider !== "stripe" && provider !== "paypal") return NextResponse.json({ error: "Unknown payment provider." }, { status: 404 });
  const mode = getBillingMode();
  const configured = provider === "stripe" ? isStripeCheckoutConfigured : isPayPalCheckoutConfigured;
  if (!mode || !configured(mode)) return NextResponse.json({ error: "Payment webhook unavailable." }, { status: 503 });
  const raw = await readBody(request);
  if (raw === null) return NextResponse.json({ error: "Webhook is too large." }, { status: 413 });

  let event;
  try {
    event = provider === "stripe"
      ? await verifyStripeWebhook(raw, request.headers.get("stripe-signature"), mode)
      : await verifyPayPalWebhook(raw, request.headers, mode);
  } catch (error) {
    if (error instanceof StripeWebhookAuthenticationError || error instanceof PayPalWebhookAuthenticationError) {
      return NextResponse.json({ error: "Invalid payment webhook." }, { status: 400 });
    }
    throw error;
  }
  if (!event) return NextResponse.json({ received: true });
  try {
    const order = await settleBillingEvent(provider, event);
    if (order && provider === "paypal" && event.kind === "approved") await captureBillingPayPal(order);
    return NextResponse.json({ received: true });
  } catch (error) {
    if (error instanceof PaymentMismatch) return NextResponse.json({ error: "Payment and order do not match." }, { status: 409 });
    throw error;
  }
});
