import type { BillingMode, BillingProvider } from "@/server/billing/payment-gateway";

type Order = {
  id: string;
  provider: BillingProvider;
  providerOrderId: string | null;
  mode: BillingMode;
  status: string;
};

export type BillingReturnQuery = {
  plan?: string | string[];
  order?: string | string[];
  token?: string | string[];
  result?: string | string[];
};

export function selectBillingReturn<T extends Order>(
  orders: T[],
  query: BillingReturnQuery,
  options: { canPurchase: boolean; paypalConfigured: boolean; activeMode: BillingMode | null },
) {
  if (typeof query.order !== "string" || query.order.length > 100) return null;
  if (query.result !== "success" && query.result !== "cancel" && query.result !== "cancelled") return null;
  const order = orders.find((candidate) => candidate.id === query.order);
  if (!order) return null;
  const cancelled = query.result !== "success";
  const canCapture = !cancelled && options.canPurchase && options.paypalConfigured && order.mode === options.activeMode &&
    order.provider === "paypal" && order.status === "pending" && order.providerOrderId !== null &&
    typeof query.token === "string" && query.token === order.providerOrderId;
  return { order, canCapture, cancelled };
}
