import type { BillingProvider, CheckoutCurrency } from "./payment-gateway";
import { PLANS } from "./plans";

export type PaidCheckoutPlan = "pro" | "scale";
export type CheckoutPrices = { currency: CheckoutCurrency; amounts: Record<PaidCheckoutPlan, number> };

function positiveMinor(value?: string) {
  if (!value || !/^[1-9]\d{0,7}$/.test(value.trim())) return null;
  return Number(value.trim());
}

export function checkoutPrices(provider: BillingProvider, env: Readonly<Record<string, string | undefined>> = process.env): CheckoutPrices | null {
  const currency = provider === "stripe" ? env.STRIPE_CHECKOUT_CURRENCY?.trim().toUpperCase() || "USD" : "USD";
  if (currency === "USD") {
    if (PLANS.pro.priceUsd === null || PLANS.scale.priceUsd === null) return null;
    return { currency, amounts: { pro: PLANS.pro.priceUsd * 100, scale: PLANS.scale.priceUsd * 100 } };
  }
  if (currency !== "CNY") return null;
  const pro = positiveMinor(env.STRIPE_CNY_PRO_PRICE_MINOR);
  const scale = positiveMinor(env.STRIPE_CNY_SCALE_PRICE_MINOR);
  return pro && scale ? { currency, amounts: { pro, scale } } : null;
}
