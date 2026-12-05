import { createHash } from "node:crypto";
import { z } from "zod";

import type { CheckoutInput, HostedCheckout, PaymentEvent } from "./payment-gateway";

type Mode = CheckoutInput["mode"];
const apiOrigins = {
  test: "https://api-m.sandbox.paypal.com",
  live: "https://api-m.paypal.com",
};
const paypalApiHosts = new Set([
  "api-m.sandbox.paypal.com", "api.sandbox.paypal.com", "api-m.paypal.com", "api.paypal.com",
]);

const paypalId = z.string().regex(/^[A-Z0-9]{1,36}$/);
const localId = z.string().regex(/^[a-zA-Z0-9_-]{1,127}$/);
const money = z.object({ currency_code: z.literal("USD"), value: z.string() });
const link = z.object({ href: z.string(), rel: z.string() });
const resource = z.object({
  id: paypalId,
  status: z.string().optional(),
  custom_id: localId.optional(),
  amount: money.optional(),
  create_time: z.string().optional(),
  supplementary_data: z.object({
    related_ids: z.object({ order_id: paypalId.optional(), capture_id: paypalId.optional() }).optional(),
  }).optional(),
  links: z.array(link).optional(),
});
const order = z.object({
  id: paypalId,
  status: z.string().optional(),
  links: z.array(link).optional(),
  purchase_units: z.array(z.object({
    reference_id: localId.optional(),
    custom_id: localId.optional(),
    payments: z.object({ captures: z.array(resource).optional() }).optional(),
  })).optional(),
});
const notification = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,127}$/),
  event_type: z.string(),
  create_time: z.string(),
  resource: z.unknown(),
});

class PayPalRequestError extends Error {
  constructor(readonly issue: string | undefined) {
    super("PayPal could not complete the payment request.");
  }
}

export class PayPalWebhookAuthenticationError extends Error {
  constructor() {
    super("PayPal webhook authentication failed.");
  }
}

function credentials(mode: Mode) {
  const prefix = mode === "live" ? "PAYPAL_LIVE" : "PAYPAL_TEST";
  const clientId = process.env[`${prefix}_CLIENT_ID`]?.trim();
  const clientSecret = process.env[`${prefix}_CLIENT_SECRET`]?.trim();
  const webhookId = process.env[`${prefix}_WEBHOOK_ID`]?.trim();
  return clientId && clientSecret && webhookId ? { clientId, clientSecret, webhookId } : undefined;
}

export function isPayPalCheckoutConfigured(mode: Mode) {
  return Boolean(credentials(mode));
}

async function requestJson(origin: string, path: string, init: RequestInit) {
  const response = await fetch(`${origin}${path}`, {
    ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(12_000),
  });
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = z.object({ details: z.array(z.object({ issue: z.string() })).optional() }).safeParse(json);
    throw new PayPalRequestError(parsed.success ? parsed.data.details?.[0]?.issue : undefined);
  }
  return json;
}

async function connect(mode: Mode) {
  const config = credentials(mode);
  if (!config) throw new Error("PayPal checkout is not configured.");
  const origin = apiOrigins[mode];
  const authorization = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64");
  const { access_token } = z.object({ access_token: z.string().min(1) }).parse(await requestJson(origin, "/v1/oauth2/token", {
    method: "POST",
    headers: { Authorization: `Basic ${authorization}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  }));
  return {
    webhookId: config.webhookId,
    get(path: string) {
      return requestJson(origin, path, {
        method: "GET", headers: { Authorization: `Bearer ${access_token}`, Accept: "application/json" },
      });
    },
    post(path: string, body: object, key?: string) {
      return requestJson(origin, path, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${access_token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
          Prefer: "return=representation",
          ...(key ? { "PayPal-Request-Id": key } : {}),
        },
        body: JSON.stringify(body),
      });
    },
  };
}

function idempotencyKey(operation: string, orderId: string) {
  return createHash("sha256").update(`cip.paypal.${operation}.${orderId}`).digest("hex").slice(0, 32);
}

function amountInUSD(amountMinor: number) {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 1) throw new Error("The PayPal payment amount is invalid.");
  return `${Math.floor(amountMinor / 100)}.${String(amountMinor % 100).padStart(2, "0")}`;
}

function normalizeMoney(value: z.infer<typeof money> | undefined) {
  const match = value?.value.match(/^(\d{1,14})(?:\.(\d{1,2}))?$/);
  if (!match) throw new Error("The PayPal payment amount is invalid.");
  const amountMinor = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 1) throw new Error("The PayPal payment amount is invalid.");
  return { amountMinor, currency: "USD" };
}

function approvalUrl(links: z.infer<typeof link>[], providerOrderId: string, mode: Mode) {
  const expected = mode === "live" ? "https://www.paypal.com" : "https://www.sandbox.paypal.com";
  for (const { href, rel } of links) {
    if (rel !== "approve" && rel !== "payer-action") continue;
    const url = URL.parse(href);
    if (url && !url.username && !url.password && url.origin === expected &&
      url.pathname === "/checkoutnow" && url.searchParams.get("token") === providerOrderId) {
      return url.href;
    }
  }
  throw new Error("PayPal did not return a trusted approval URL.");
}

export async function createPayPalCheckout(input: CheckoutInput): Promise<HostedCheckout> {
  const orderId = localId.parse(input.orderId);
  const value = amountInUSD(input.amountMinor);
  const api = await connect(input.mode);
  const session = order.parse(await api.post("/v2/checkout/orders", {
    intent: "CAPTURE",
    purchase_units: [{
      reference_id: orderId,
      custom_id: orderId,
      description: input.title.slice(0, 127),
      amount: { value, currency_code: input.currency },
    }],
    payment_source: { paypal: { experience_context: {
      return_url: input.successUrl,
      cancel_url: input.cancelUrl,
      shipping_preference: "NO_SHIPPING",
      user_action: "PAY_NOW",
    } } },
  }, idempotencyKey("create", orderId)));
  return { providerOrderId: session.id, checkoutUrl: approvalUrl(session.links ?? [], session.id, input.mode) };
}

function dateOrNull(value: string | undefined) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
}

export async function capturePayPalCheckout(input: {
  orderId: string; providerOrderId: string; mode: Mode;
}): Promise<PaymentEvent | null> {
  const orderId = localId.parse(input.orderId);
  const providerOrderId = paypalId.parse(input.providerOrderId);
  const api = await connect(input.mode);
  const path = `/v2/checkout/orders/${providerOrderId}`;
  const result = await api.post(`${path}/capture`, {}, idempotencyKey("capture", orderId)).catch((error: unknown) => {
    if (error instanceof PayPalRequestError && error.issue === "ORDER_ALREADY_CAPTURED") return api.get(path);
    if (error instanceof PayPalRequestError && ["ORDER_NOT_APPROVED", "PAYER_ACTION_REQUIRED"].includes(error.issue ?? "")) {
      return null;
    }
    throw error;
  });
  if (result === null) return null;
  const receipt = order.parse(result);
  const unit = receipt.purchase_units?.[0];
  const capture = unit?.payments?.captures?.[0];
  if (receipt.id !== providerOrderId || receipt.purchase_units?.length !== 1 ||
    (unit?.custom_id ?? unit?.reference_id) !== orderId ||
    (capture?.custom_id && capture.custom_id !== orderId) ||
    (unit?.payments?.captures?.length ?? 0) > 1) {
    throw new Error("The PayPal payment reference does not match this order.");
  }
  if (!capture || receipt.status !== "COMPLETED" || capture.status !== "COMPLETED") return null;
  return {
    id: `capture.${capture.id}`, kind: "paid", occurredAt: dateOrNull(capture.create_time) ?? new Date(),
    mode: input.mode, orderId, providerOrderId, paymentId: capture.id, paymentMethod: "paypal",
    ...normalizeMoney(capture.amount),
  };
}

function signedTransmission(headers: Headers) {
  const pairs = ["auth-algo", "cert-url", "transmission-id", "transmission-sig", "transmission-time"] as const;
  const entries = pairs.map((key) => [key.replaceAll("-", "_"), headers.get(`paypal-${key}`)]);
  if (entries.some(([, value]) => !value || value.length > 1000)) throw new PayPalWebhookAuthenticationError();
  const signature = Object.fromEntries(entries);
  const url = URL.parse(signature.cert_url ?? "");
  if (!url || url.protocol !== "https:" || !paypalApiHosts.has(url.hostname) || url.port || url.username ||
    url.password || !url.pathname.startsWith("/v1/notifications/certs/") ||
    !dateOrNull(signature.transmission_time ?? undefined)) {
    throw new PayPalWebhookAuthenticationError();
  }
  return signature;
}

function linkedCapture(value: z.infer<typeof resource>) {
  const suppliedId = value.supplementary_data?.related_ids?.capture_id;
  if (suppliedId) return suppliedId;
  for (const { rel, href } of value.links ?? []) {
    if (rel !== "up") continue;
    const url = URL.parse(href);
    if (!url || url.protocol !== "https:" || !paypalApiHosts.has(url.hostname) || url.port || url.username || url.password) continue;
    const match = /^\/v2\/payments\/captures\/([A-Z0-9]{1,36})$/.exec(url.pathname);
    if (match) return match[1];
  }
}

export async function verifyPayPalWebhook(rawBody: string, headers: Headers, mode: Mode): Promise<PaymentEvent | null> {
  const signature = signedTransmission(headers);
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new PayPalWebhookAuthenticationError();
  }
  const envelope = notification.safeParse(parsed);
  if (!envelope.success) throw new PayPalWebhookAuthenticationError();
  const occurredAt = dateOrNull(envelope.data.create_time);
  if (!occurredAt) throw new PayPalWebhookAuthenticationError();

  const api = await connect(mode);
  const verification = z.object({ verification_status: z.enum(["SUCCESS", "FAILURE"]) }).parse(
    await api.post("/v1/notifications/verify-webhook-signature", {
      ...signature, webhook_id: api.webhookId, webhook_event: parsed,
    }),
  );
  if (verification.verification_status !== "SUCCESS") throw new PayPalWebhookAuthenticationError();

  const base = { id: envelope.data.id, occurredAt, mode };
  const payload = envelope.data.resource;
  switch (envelope.data.event_type) {
    case "CHECKOUT.ORDER.APPROVED": {
      const approved = order.parse(payload);
      const unit = approved.purchase_units?.length === 1 ? approved.purchase_units[0] : undefined;
      const orderId = unit?.custom_id ?? unit?.reference_id;
      return { ...base, kind: "approved", orderId, providerOrderId: approved.id };
    }
    case "PAYMENT.CAPTURE.COMPLETED": {
      const captured = resource.parse(payload);
      if (captured.status !== "COMPLETED") return null;
      return {
        ...base, kind: "paid", orderId: captured.custom_id, paymentId: captured.id,
        providerOrderId: captured.supplementary_data?.related_ids?.order_id,
        paymentMethod: "paypal", ...normalizeMoney(captured.amount),
      };
    }
    case "PAYMENT.CAPTURE.DENIED":
    case "PAYMENT.CAPTURE.REVERSED": {
      const changed = resource.parse(payload);
      return {
        ...base, kind: envelope.data.event_type === "PAYMENT.CAPTURE.DENIED" ? "failed" : "reversed",
        orderId: changed.custom_id, paymentId: linkedCapture(changed) ?? changed.id,
        providerOrderId: changed.supplementary_data?.related_ids?.order_id,
      };
    }
    case "PAYMENT.CAPTURE.REFUNDED": {
      const original = resource.parse(payload);
      if (original.status && original.status !== "COMPLETED") return null;
      // The refund ID is independent of both the event ID and the capture ID.
      // PayPal refunds can arrive out of order, so record each completed refund once.
      const refund = original.status && original.amount && linkedCapture(original)
        ? original
        : resource.parse(await api.get(`/v2/payments/refunds/${original.id}`));
      if (refund.id !== original.id) throw new Error("The PayPal refund receipt does not match this event.");
      if (refund.status !== "COMPLETED") return null;
      const paymentId = linkedCapture(refund) ?? linkedCapture(original);
      if (!paymentId) throw new Error("The PayPal refund is missing its capture reference.");
      return {
        ...base, kind: "refund", orderId: refund.custom_id, refundId: refund.id, paymentId,
        providerOrderId: refund.supplementary_data?.related_ids?.order_id,
        ...normalizeMoney(refund.amount ?? original.amount),
      };
    }
    default:
      return null;
  }
}
