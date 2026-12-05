import { createHmac, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import { stripeTestWallets, type CheckoutInput, type HostedCheckout, type PaymentEvent, type StripeTestWallet } from "./payment-gateway";

const apiVersion = "2026-11-18.endive";
const signingToleranceSeconds = 300;
const refundPageSize = 100;
const refundPageLimit = 8;
const environmentForTestWallet: Record<StripeTestWallet, string> = {
  alipay: "STRIPE_TEST_ALIPAY_CONFIGURATION",
  wechat_pay: "STRIPE_TEST_WECHAT_PAY_CONFIGURATION",
};
const opaqueId = z.string().min(1).max(200);
const apiId = z.string().regex(/^[A-Za-z0-9_]{3,200}$/);
const cents = z.number().int().safe().positive();
const orderMetadata = z.object({ cip_order_id: opaqueId.optional() });
const paymentIntent = z.union([opaqueId, z.object({ id: opaqueId })]).transform((value) => (
  typeof value === "string" ? value : value.id
)).refine((value) => value.startsWith("pi_"));
const currency = z.string().regex(/^[a-z]{3}$/).transform((value) => value.toUpperCase());

const checkoutResponse = z.object({
  id: opaqueId,
  url: z.url(),
  livemode: z.boolean(),
});

const stripeEvent = z.object({
  id: opaqueId,
  created: z.number().int().positive(),
  livemode: z.boolean(),
  type: z.string(),
  data: z.object({ object: z.record(z.string(), z.unknown()) }),
});

const checkoutSession = z.object({
  id: opaqueId,
  object: z.literal("checkout.session"),
  mode: z.literal("payment"),
  metadata: orderMetadata,
  client_reference_id: opaqueId.nullish(),
  payment_status: z.enum(["paid", "unpaid", "no_payment_required"]),
  payment_intent: paymentIntent.nullish(),
  amount_total: cents.nullish(),
  currency: currency.nullish(),
});

const charge = z.object({
  object: z.literal("charge"),
  metadata: orderMetadata,
  payment_intent: paymentIntent,
  currency,
  paid: z.boolean(),
  captured: z.boolean(),
  status: z.literal("succeeded"),
  amount_captured: cents,
  payment_method_details: z.object({
    type: z.string().regex(/^[a-z0-9_]{1,64}$/),
    card: z.object({
      wallet: z.object({ type: z.string().regex(/^[a-z0-9_]{1,64}$/) }).nullish(),
    }).optional(),
  }).nullish(),
});

const refundableCharge = charge.extend({ id: apiId });
const chargeReference = z.union([apiId, z.object({ id: apiId })]).transform((value) => (
  typeof value === "string" ? value : value.id
));
const stripeRefund = z.object({
  id: apiId,
  object: z.literal("refund"),
  amount: cents,
  currency,
  charge: chargeReference.nullable(),
  payment_intent: paymentIntent.nullable(),
  status: z.enum(["pending", "requires_action", "succeeded", "failed", "canceled"]).nullable(),
});
const refundPage = z.object({
  object: z.literal("list"),
  has_more: z.boolean(),
  data: z.array(stripeRefund).max(refundPageSize),
});

const lostDispute = z.object({
  object: z.literal("dispute"),
  status: z.literal("lost"),
  payment_intent: paymentIntent,
  amount: cents.optional(),
  currency: currency.optional(),
});

export class StripeWebhookAuthenticationError extends Error {
  constructor() {
    super("Stripe webhook authentication failed.");
  }
}

export class StripeRefundReconciliationError extends Error {
  constructor() {
    super("Stripe refund reconciliation could not be completed.");
  }
}

function stripeSecrets(mode: CheckoutInput["mode"]) {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  const webhook = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (
    key && (key.startsWith(`sk_${mode}_`) || key.startsWith(`rk_${mode}_`)) &&
    webhook?.startsWith("whsec_")
  ) return { key, webhook };
  return null;
}

export function isStripeCheckoutConfigured(mode: CheckoutInput["mode"]) {
  return stripeSecrets(mode) !== null;
}

function testWalletConfiguration(wallet: StripeTestWallet) {
  const configuration = process.env[environmentForTestWallet[wallet]]?.trim();
  return configuration && /^pmc_[A-Za-z0-9]{1,96}$/.test(configuration) ? configuration : undefined;
}

export function getStripeTestWallets(): StripeTestWallet[] {
  return isStripeCheckoutConfigured("test") ? stripeTestWallets.filter(testWalletConfiguration) : [];
}

export async function createStripeCheckout(input: CheckoutInput, send: typeof fetch = fetch): Promise<HostedCheckout> {
  const secrets = stripeSecrets(input.mode);
  if (!secrets) throw new Error("Stripe is not configured for this payment mode.");
  if (!cents.safeParse(input.amountMinor).success || (input.currency !== "USD" && input.currency !== "CNY")) {
    throw new Error("Stripe checkout requires a positive USD or CNY amount.");
  }
  if (input.testWallet && (input.mode !== "test" || !stripeTestWallets.includes(input.testWallet))) {
    throw new Error("Forcing a Stripe wallet is allowed only in test mode.");
  }
  const configuration = input.testWallet && testWalletConfiguration(input.testWallet);
  if (input.testWallet && !configuration) throw new Error("The selected Stripe test wallet is not configured.");
  const body = new URLSearchParams({
    mode: "payment",
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    client_reference_id: input.orderId,
    "metadata[cip_order_id]": input.orderId,
    "payment_intent_data[metadata][cip_order_id]": input.orderId,
    "line_items[0][price_data][currency]": input.currency.toLowerCase(),
    "line_items[0][price_data][unit_amount]": String(input.amountMinor),
    "line_items[0][price_data][product_data][name]": input.title,
    "line_items[0][quantity]": "1",
    "adaptive_pricing[enabled]": "false",
  });
  if (configuration) body.set("payment_method_configuration", configuration);
  if (input.testWallet !== "alipay") body.set("payment_method_options[wechat_pay][client]", "web");
  const response = await send("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secrets.key}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": `cip-checkout-${input.orderId}`,
      "Stripe-Version": apiVersion,
    },
    body,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Stripe checkout returned HTTP ${response.status}.`);
  const result = checkoutResponse.parse(await response.json());
  const url = new URL(result.url);
  if (
    result.livemode !== (input.mode === "live") || !result.id.startsWith("cs_") ||
    url.origin !== "https://checkout.stripe.com" || url.username || url.password
  ) throw new Error("Stripe checkout returned an unexpected hosted session.");
  return { providerOrderId: result.id, checkoutUrl: url.href };
}

function authenticate(raw: string, signature: string | null, webhook: string, now: number) {
  const parts = (signature ?? "").split(",").map((part) => part.trim());
  const timestamps = parts.filter((part) => part.startsWith("t=")).map((part) => part.slice(2));
  const time = Number(timestamps[0]);
  if (
    timestamps.length !== 1 || !/^\d+$/.test(timestamps[0]) || !Number.isSafeInteger(time) ||
    Math.abs(Math.floor(now / 1000) - time) > signingToleranceSeconds
  ) throw new StripeWebhookAuthenticationError();

  const expected = createHmac("sha256", webhook).update(timestamps[0]).update(".").update(raw).digest();
  const matched = parts.some((part) => /^v1=[0-9a-f]{64}$/i.test(part) &&
    timingSafeEqual(expected, Buffer.from(part.slice(3), "hex")));
  if (!matched) throw new StripeWebhookAuthenticationError();
}

async function reconcileRefunds(
  data: Record<string, unknown>,
  key: string,
  send: typeof fetch,
): Promise<Pick<PaymentEvent, "orderId" | "paymentId" | "currency" | "amountMinor" | "paymentMethod"> | null> {
  const signal = AbortSignal.timeout(12_000);
  async function getStripe(url: URL): Promise<unknown> {
    const response = await send(url, {
      headers: { Authorization: `Bearer ${key}`, "Stripe-Version": apiVersion, Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal,
    });
    if (!response.ok) throw new StripeRefundReconciliationError();
    return response.json();
  }

  try {
    let receipt: z.infer<typeof refundableCharge>;
    let triggeredRefund: string | undefined;
    if (data.object === "charge") {
      if (!orderMetadata.safeParse(data.metadata).data?.cip_order_id) return null;
      receipt = refundableCharge.parse(data);
    } else {
      const notification = stripeRefund.parse(data);
      if (!notification.charge || !notification.payment_intent) return null;
      receipt = refundableCharge.parse(await getStripe(new URL(`https://api.stripe.com/v1/charges/${notification.charge}`)));
      if (receipt.id !== notification.charge || receipt.payment_intent !== notification.payment_intent ||
        receipt.currency !== notification.currency) throw new StripeRefundReconciliationError();
      if (notification.status === "succeeded") triggeredRefund = notification.id;
    }

    const orderId = receipt.metadata.cip_order_id;
    if (!orderId || !receipt.paid || !receipt.captured) return null;
    const url = new URL("https://api.stripe.com/v1/refunds");
    url.searchParams.set("charge", receipt.id);
    url.searchParams.set("limit", String(refundPageSize));
    const seen = new Set<string>();
    let amountMinor = 0;
    let triggerSeen = !triggeredRefund;

    for (let page = 0; page < refundPageLimit; page++) {
      const listing = refundPage.parse(await getStripe(url));
      for (const refund of listing.data) {
        if (refund.charge !== receipt.id || refund.payment_intent !== receipt.payment_intent ||
          refund.currency !== receipt.currency || seen.has(refund.id)) throw new StripeRefundReconciliationError();
        seen.add(refund.id);
        if (refund.status !== "succeeded") continue;
        if (refund.id === triggeredRefund) triggerSeen = true;
        amountMinor += refund.amount;
        if (amountMinor > receipt.amount_captured) throw new StripeRefundReconciliationError();
      }
      if (!listing.has_more) {
        if (!triggerSeen) throw new StripeRefundReconciliationError();
        if (!amountMinor) return null;
        const details = receipt.payment_method_details;
        const method = details?.card?.wallet?.type ?? details?.type;
        return {
          orderId, paymentId: receipt.payment_intent, currency: receipt.currency, amountMinor,
          ...(method && { paymentMethod: method }),
        };
      }
      const cursor = listing.data.at(-1)?.id;
      if (!cursor) throw new StripeRefundReconciliationError();
      url.searchParams.set("starting_after", cursor);
    }
    throw new StripeRefundReconciliationError();
  } catch {
    throw new StripeRefundReconciliationError();
  }
}

export async function verifyStripeWebhook(
  rawBody: string,
  signature: string | null,
  mode: CheckoutInput["mode"],
  now = Date.now(),
  send: typeof fetch = fetch,
): Promise<PaymentEvent | null> {
  const secrets = stripeSecrets(mode);
  if (!secrets) throw new Error("Stripe is not configured for this payment mode.");
  authenticate(rawBody, signature, secrets.webhook, now);
  let event: z.infer<typeof stripeEvent>;
  try {
    event = stripeEvent.parse(JSON.parse(rawBody));
  } catch {
    throw new StripeWebhookAuthenticationError();
  }
  if (event.livemode !== (mode === "live")) throw new StripeWebhookAuthenticationError();

  const occurredAt = new Date(event.created * 1000);
  if (!Number.isFinite(occurredAt.valueOf())) throw new StripeWebhookAuthenticationError();
  const common = { id: event.id, mode, occurredAt };
  const data = event.data.object;
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.async_payment_failed":
    case "checkout.session.expired": {
      const orderId = orderMetadata.safeParse(data.metadata).data?.cip_order_id;
      if (!orderId) return null;
      const session = checkoutSession.parse(data);
      if (!session.id.startsWith("cs_") || session.client_reference_id !== orderId) {
        throw new Error("Inconsistent Stripe checkout order reference.");
      }
      const reference = { ...common, orderId, providerOrderId: session.id };
      if (event.type === "checkout.session.expired" || event.type === "checkout.session.async_payment_failed") {
        return { ...reference, kind: "failed" };
      }
      if (session.payment_status === "paid") {
        if (!session.payment_intent || !session.amount_total || !session.currency) {
          throw new Error("Stripe paid checkout is missing required payment details.");
        }
        return {
          ...reference, kind: "paid", paymentId: session.payment_intent,
          currency: session.currency, amountMinor: session.amount_total,
        };
      }
      if (event.type === "checkout.session.completed" && session.payment_status === "unpaid") {
        return { ...reference, kind: "approved" };
      }
      return null;
    }
    case "charge.succeeded": {
      const orderId = orderMetadata.safeParse(data.metadata).data?.cip_order_id;
      if (!orderId) return null;
      const payment = charge.parse(data);
      if (!payment.paid || !payment.captured) return null;
      const details = payment.payment_method_details;
      const method = details?.card?.wallet?.type ?? details?.type;
      return {
        ...common, orderId, kind: "paid",
        paymentId: payment.payment_intent, currency: payment.currency, amountMinor: payment.amount_captured,
        ...(method && { paymentMethod: method }),
      };
    }
    case "charge.refunded":
    case "refund.created":
    case "refund.updated":
    case "refund.failed": {
      const result = await reconcileRefunds(data, secrets.key, send);
      return result && { ...common, kind: "refund", ...result };
    }
    case "charge.dispute.closed": {
      if (data.status !== "lost" || !data.payment_intent) return null;
      const dispute = lostDispute.parse(data);
      return {
        ...common, kind: "reversed", paymentId: dispute.payment_intent,
        ...(dispute.amount !== undefined && { amountMinor: dispute.amount }),
        ...(dispute.currency && { currency: dispute.currency }),
      };
    }
    default:
      return null;
  }
}
