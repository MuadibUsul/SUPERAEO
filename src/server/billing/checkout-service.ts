import type { BillingOrder, Prisma } from "@/generated/prisma/client";
import type { Locale } from "@/i18n/config";
import { getPublicOrigin } from "@/lib/public-discovery";
import type { AuthSession } from "@/server/auth/session";
import { getPrisma } from "@/server/db";
import { resolveBillingEntitlement, resolveSandboxBillingEntitlement } from "./entitlements";
import type { BillingMode, BillingProvider, PaymentEvent, StripeTestWallet } from "./payment-gateway";
import { advancePayment, grantingStatuses, PaymentMismatch } from "./payment-policy";
import { checkoutPrices, type PaidCheckoutPlan } from "./checkout-price";
import { capturePayPalCheckout, createPayPalCheckout, isPayPalCheckoutConfigured } from "./paypal-checkout";
import { createStripeCheckout, getStripeTestWallets, isStripeCheckoutConfigured } from "./stripe-checkout";

type Actor = { organizationId: string; userId: string };

export class BillingCheckoutError extends Error {
  constructor(message: string, readonly status: 400 | 403 | 404 | 409 | 503) {
    super(message);
  }
}

export function getBillingMode(): BillingMode | null {
  if (process.env.BILLING_MODE === "test" || process.env.BILLING_MODE === "live") return process.env.BILLING_MODE;
  return null;
}

function returnOrigin(mode: BillingMode | null) {
  const origin = getPublicOrigin();
  if (!mode || !origin) return undefined;
  if (origin.protocol === "https:") return origin;
  if (mode === "test" && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)) return origin;
}

export function checkoutAvailability() {
  const mode = getBillingMode();
  const origin = returnOrigin(mode);
  const stripe = checkoutPrices("stripe");
  const paypal = checkoutPrices("paypal");
  return {
    mode, origin,
    prices: { stripe, paypal },
    testWallets: mode === "test" ? getStripeTestWallets() : [],
    providers: {
      stripe: !!(mode && origin && stripe && isStripeCheckoutConfigured(mode)),
      paypal: !!(mode && origin && paypal && isPayPalCheckoutConfigured(mode)),
    },
  };
}

export function billingActor(session: AuthSession): Actor | null {
  const organization = session.activeOrganization;
  const membership = session.user.memberships.find((item) => item.organizationId === organization?.id);
  if (organization?.type !== "customer" || membership?.role !== "customer_owner" || session.role !== "customer_owner") return null;
  return { organizationId: organization.id, userId: session.user.id };
}

export async function getBillingPage(organizationId: string) {
  const prisma = getPrisma();
  const { mode, providers, prices, testWallets } = checkoutAvailability();
  const [organization, orders] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { id: true, plan: true, planRenewsAt: true } }),
    prisma.billingOrder.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 30 }),
  ]);
  const [effective, sandbox] = await Promise.all([
    resolveBillingEntitlement(organization, prisma),
    mode === "test" ? resolveSandboxBillingEntitlement(organizationId, prisma) : null,
  ]);
  return { mode, providers, prices, testWallets, orders, effective, sandbox };
}

async function lockBilling(tx: Prisma.TransactionClient, organizationId: string) {
  await tx.$queryRaw`SELECT 1 AS acquired FROM pg_advisory_xact_lock(hashtext(${`billing:${organizationId}`}))`;
}

export async function startBillingCheckout(actor: Actor, plan: PaidCheckoutPlan, provider: BillingProvider, locale: Locale, testWallet?: StripeTestWallet) {
  const { mode, origin, providers, prices, testWallets } = checkoutAvailability();
  if (testWallet && (provider !== "stripe" || !testWallets.includes(testWallet))) {
    throw new BillingCheckoutError("A specific wallet can only be selected in the Stripe sandbox.", 400);
  }
  if (!mode || !origin || !providers[provider]) throw new BillingCheckoutError("This payment provider is unavailable.", 503);
  const quote = prices[provider];
  if (!quote) throw new BillingCheckoutError("This plan is unavailable.", 409);
  const { currency } = quote;
  const amountMinor = quote.amounts[plan];
  const prisma = getPrisma();
  const order = await prisma.$transaction(async (tx) => {
    await lockBilling(tx, actor.organizationId);
    const organization = await tx.organization.findUniqueOrThrow({
      where: { id: actor.organizationId },
      select: { id: true, plan: true, planRenewsAt: true },
    });
    const effective = await resolveBillingEntitlement(organization, tx);
    if (mode === "live" && plan === "pro" && effective.plan === "scale") {
      throw new BillingCheckoutError("Scale already includes Pro. Purchase Pro when your Scale access ends.", 409);
    }
    const reusable = await tx.billingOrder.findFirst({
      where: {
        organizationId: actor.organizationId, plan, provider, mode, amountMinor, currency, status: "pending",
        requestedMethod: testWallet ?? null,
        createdAt: { gt: new Date(Date.now() - 60 * 60_000) },
      },
      orderBy: { createdAt: "desc" },
    });
    return reusable ?? tx.billingOrder.create({
      data: { organizationId: actor.organizationId, createdBy: actor.userId, plan, provider, mode, amountMinor, currency, requestedMethod: testWallet },
    });
  });
  if (order.checkoutUrl) return { checkoutUrl: order.checkoutUrl };

  const returnToBilling = new URL(`/${locale}/app/billing`, origin);
  returnToBilling.searchParams.set("order", order.id);
  returnToBilling.searchParams.set("result", "success");
  const successUrl = returnToBilling.href;
  returnToBilling.searchParams.set("result", "cancel");
  const input = {
    orderId: order.id, title: plan === "pro" ? "CIP Pro · 30 days" : "CIP Scale · 30 days",
    currency, amountMinor, successUrl, cancelUrl: returnToBilling.href, mode, testWallet,
  };
  const checkout = await (provider === "stripe" ? createStripeCheckout(input) : createPayPalCheckout(input));
  const updated = await prisma.billingOrder.updateMany({
    where: { id: order.id, status: "pending", OR: [{ providerOrderId: null }, { providerOrderId: checkout.providerOrderId }] },
    data: { providerOrderId: checkout.providerOrderId, checkoutUrl: checkout.checkoutUrl },
  });
  if (!updated.count) throw new BillingCheckoutError("The order changed. Refresh before checking out again.", 409);
  return { checkoutUrl: checkout.checkoutUrl };
}

async function locateOrder(provider: BillingProvider, event: PaymentEvent) {
  if (!event.orderId && !event.providerOrderId && !event.paymentId) return null;
  const prisma = getPrisma();
  return prisma.billingOrder.findFirst({
    where: {
      provider, mode: event.mode,
      OR: [
        ...(event.orderId ? [{ id: event.orderId }] : []),
        ...(event.providerOrderId ? [{ providerOrderId: event.providerOrderId }] : []),
        ...(event.paymentId ? [{ providerPaymentId: event.paymentId }] : []),
      ],
    },
  });
}

function assertOrderMatches(order: BillingOrder, event: PaymentEvent) {
  if ((event.orderId && order.id !== event.orderId)
    || (event.providerOrderId && order.providerOrderId && event.providerOrderId !== order.providerOrderId)
    || (event.paymentId && order.providerPaymentId && event.paymentId !== order.providerPaymentId)) {
    throw new PaymentMismatch("Provider receipt conflicts with the local order.");
  }
}

export async function settleBillingEvent(provider: BillingProvider, event: PaymentEvent): Promise<BillingOrder | null> {
  const found = await locateOrder(provider, event);
  if (!found) return null;
  return getPrisma().$transaction(async (tx) => {
    await lockBilling(tx, found.organizationId);
    const order = await tx.billingOrder.findUniqueOrThrow({ where: { id: found.id } });
    assertOrderMatches(order, event);
    const recorded = await tx.billingEvent.createMany({
      data: { orderId: order.id, provider, mode: order.mode, externalId: event.id, kind: event.kind },
      skipDuplicates: true,
    });
    if (!recorded.count) return order;
    if (event.kind === "refund" && event.refundId && await tx.billingMovement.findUnique({
      where: { orderId_kind_reference: { orderId: order.id, kind: "refund", reference: event.refundId } },
    })) return order;
    if (order.requestedMethod && event.kind === "paid") {
      if (!event.paymentMethod) return order;
      if (event.paymentMethod !== order.requestedMethod) throw new PaymentMismatch("The sandbox order was paid through a different method.");
    }

    const now = new Date();
    const current = event.kind === "paid" && !order.paidAt
      ? await tx.billingOrder.findFirst({
          where: {
            organizationId: order.organizationId, plan: { in: order.plan === "pro" ? ["pro", "scale"] : ["scale"] }, mode: order.mode,
            status: { in: grantingStatuses }, grantUntil: { gt: now },
          },
          orderBy: { grantUntil: "desc" }, select: { grantUntil: true },
        })
      : null;
    const { patch, movement } = advancePayment(order, event, now, current?.grantUntil);
    if (movement) {
      await tx.billingMovement.create({
        data: { ...movement, orderId: order.id, provider, mode: order.mode, currency: order.currency, occurredAt: event.occurredAt },
      });
    }
    return tx.billingOrder.update({
      where: { id: order.id },
      data: {
        ...patch,
        providerOrderId: order.providerOrderId ?? event.providerOrderId,
        providerPaymentId: order.providerPaymentId ?? event.paymentId,
      },
    });
  });
}

export async function captureBillingPayPal(order: BillingOrder) {
  if (order.provider !== "paypal" || !order.providerOrderId || order.paidAt
    || order.status === "refunded" || order.status === "disputed") return order;
  if (order.mode !== getBillingMode() || !isPayPalCheckoutConfigured(order.mode)) {
    throw new BillingCheckoutError("This order's payment mode is unavailable.", 503);
  }
  const event = await capturePayPalCheckout({ orderId: order.id, providerOrderId: order.providerOrderId, mode: order.mode });
  return event ? (await settleBillingEvent("paypal", event)) ?? order : order;
}

export async function confirmBillingPayPal(actor: Actor, orderId: string) {
  const order = await getPrisma().billingOrder.findFirst({
    where: { id: orderId, organizationId: actor.organizationId, provider: "paypal" },
  });
  if (!order) throw new BillingCheckoutError("Payment order not found.", 404);
  return captureBillingPayPal(order);
}
