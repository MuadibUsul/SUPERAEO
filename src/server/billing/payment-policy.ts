import type { BillingMovementKind, BillingOrder, BillingOrderStatus } from "@/generated/prisma/client";
import type { PaymentEvent } from "./payment-gateway";

export const dayMs = 86_400_000;
export const passDays = 30;
export const grantingStatuses: BillingOrderStatus[] = ["paid", "partially_refunded"];
export type PaymentLedgerState = Pick<BillingOrder, "mode" | "status" | "amountMinor" | "currency" | "refundedMinor" | "paidAt" | "paymentMethod">;
type Patch = Partial<Pick<BillingOrder, "status" | "paidAt" | "refundedAt" | "refundedMinor" | "grantFrom" | "grantUntil" | "paymentMethod">>;
type Transition = { patch: Patch; movement?: { kind: BillingMovementKind; amountMinor: number; reference: string } };

export class PaymentMismatch extends Error {}

export function advancePayment(order: PaymentLedgerState, event: PaymentEvent, now: Date, currentUntil?: Date | null): Transition {
  if (order.mode !== event.mode) throw new PaymentMismatch("Payment mode does not match the order.");
  if (!Number.isFinite(event.occurredAt.getTime())) throw new PaymentMismatch("Payment time is invalid.");
  if (event.kind === "approved") return { patch: {} };
  if (event.kind === "failed") return { patch: order.status === "pending" ? { status: "failed" } : {} };
  if ((event.kind !== "reversed" || event.currency) && event.currency?.toUpperCase() !== order.currency) {
    throw new PaymentMismatch("Payment currency does not match the order.");
  }

  if (event.kind === "paid") {
    if (!event.paymentId || event.amountMinor !== order.amountMinor) {
      throw new PaymentMismatch("Payment amount or receipt does not match the order.");
    }
    const method = event.paymentMethod && (!order.paymentMethod || order.paymentMethod === "card")
      ? { paymentMethod: event.paymentMethod }
      : {};
    if (order.paidAt) return { patch: method };
    const status = order.status === "disputed" ? "disputed" : order.refundedMinor >= order.amountMinor ? "refunded"
      : order.refundedMinor > 0 ? "partially_refunded" : "paid";
    const patch: Patch = { ...method, status, paidAt: event.occurredAt };
    if (grantingStatuses.includes(status)) {
      patch.grantFrom = new Date(Math.max(now.getTime(), currentUntil?.getTime() ?? 0));
      patch.grantUntil = new Date(patch.grantFrom.getTime() + passDays * dayMs);
    }
    return { patch, movement: { kind: "charge", amountMinor: order.amountMinor, reference: event.paymentId } };
  }

  if (order.status === "disputed") return { patch: {} };
  const remaining = order.amountMinor - order.refundedMinor;
  if (event.kind === "reversed") {
    const loss = event.amountMinor ?? remaining;
    if (!Number.isSafeInteger(loss) || loss < 0 || loss > order.amountMinor) throw new PaymentMismatch("Reversal amount is invalid.");
    const delta = Math.min(loss, remaining);
    return {
      patch: { status: "disputed", refundedMinor: order.refundedMinor + delta, refundedAt: event.occurredAt },
      ...(delta > 0 ? { movement: { kind: "reversal", amountMinor: delta, reference: event.id } } : {}),
    };
  }

  const amount = event.amountMinor;
  if (amount === undefined || !Number.isSafeInteger(amount) || amount < 0 || amount > order.amountMinor) {
    throw new PaymentMismatch("Refund amount is invalid.");
  }
  const delta = event.refundId ? Math.min(remaining, amount) : amount - order.refundedMinor;
  if (delta <= 0) return { patch: {} };
  const refundedMinor = order.refundedMinor + delta;
  const status = refundedMinor >= order.amountMinor ? "refunded" : order.paidAt ? "partially_refunded" : order.status;
  return {
    patch: { refundedMinor, status, refundedAt: event.occurredAt },
    movement: { kind: "refund", amountMinor: delta, reference: event.refundId ?? event.id },
  };
}
