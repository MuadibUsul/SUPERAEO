"use client";

import { ArrowUpRight, CreditCard, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import type { CheckoutPrices } from "@/server/billing/checkout-price";
import type { BillingProvider, StripeTestWallet } from "@/server/billing/payment-gateway";

export type PaidBillingPlan = "pro" | "scale";
export type PurchasablePlan = {
  id: PaidBillingPlan;
  title: string;
  price: string;
  limits: { label: string; value: string }[];
};

const checkoutCopy = {
  "zh-CN": {
    choose: "选择套餐",
    period: "每 30 天",
    chooseProvider: "选择付款渠道",
    stripe: "打开 Stripe 收银台",
    stripeMethods: "支持符合条件的银行卡、Apple Pay、Google Pay、支付宝、微信支付和其他本地方式。具体选项由收银台显示。",
    paypal: "前往 PayPal",
    paypalMethods: "在 PayPal 批准付款并返回账单页。",
    opening: "正在打开收银台…",
    checkoutError: "暂时无法打开收银台。请稍后重试并先检查订单记录。",
    sandboxWallet: "单独验证沙盒钱包",
    wallet: { alipay: "测试支付宝", wechat_pay: "测试微信支付" },
    capture: "完成 PayPal 付款",
    capturing: "正在确认付款…",
    captured: "付款确认已提交。收到 PayPal 回执后，订单会更新。",
    captureError: "暂时无法确认付款。请刷新订单记录后再试。",
  },
  en: {
    choose: "Choose a plan",
    period: "per 30 days",
    chooseProvider: "Choose a payment provider",
    stripe: "Open Stripe Checkout",
    stripeMethods: "Eligible cards, Apple Pay, Google Pay, Alipay, WeChat Pay, and other local methods appear at checkout.",
    paypal: "Continue to PayPal",
    paypalMethods: "Approve the payment in PayPal and return to billing.",
    opening: "Opening checkout…",
    checkoutError: "Checkout could not be opened. Check your order history before trying again.",
    sandboxWallet: "Test a wallet separately",
    wallet: { alipay: "Test Alipay", wechat_pay: "Test WeChat Pay" },
    capture: "Complete PayPal payment",
    capturing: "Confirming payment…",
    captured: "Payment confirmation was submitted. The order updates when PayPal sends its receipt.",
    captureError: "Payment could not be confirmed. Refresh your order history before trying again.",
  },
} as const;

export function CustomerCheckout({
  locale,
  plans,
  selectedPlan,
  providers,
  prices,
  testWallets,
}: {
  locale: Locale;
  plans: PurchasablePlan[];
  selectedPlan: PaidBillingPlan;
  providers: Record<BillingProvider, boolean>;
  prices: Record<BillingProvider, CheckoutPrices | null>;
  testWallets: StripeTestWallet[];
}) {
  const copy = checkoutCopy[locale];
  const fieldId = useId();
  const [plan, setPlan] = useState(selectedPlan);
  const [pending, setPending] = useState<BillingProvider | null>(null);
  const [error, setError] = useState<string | null>(null);

  function price(provider: BillingProvider) {
    const quote = prices[provider];
    return quote ? new Intl.NumberFormat(locale, {
      style: "currency", currency: quote.currency, currencyDisplay: "code",
    }).format(quote.amounts[plan] / 100) : null;
  }

  async function openCheckout(provider: BillingProvider, testWallet?: StripeTestWallet) {
    setError(null);
    setPending(provider);
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan, provider, locale, testWallet }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || typeof data?.checkoutUrl !== "string") throw new Error(copy.checkoutError);
      const destination = new URL(data.checkoutUrl);
      if (destination.protocol !== "https:" || destination.username || destination.password) throw new Error(copy.checkoutError);
      window.location.assign(destination.href);
    } catch {
      setError(copy.checkoutError);
      setPending(null);
    }
  }

  return (
    <div className="space-y-6">
      <fieldset className="min-w-0" disabled={pending !== null}>
        <legend className="mb-3 text-sm font-semibold">{copy.choose}</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {plans.map((option) => (
            <label key={option.id} htmlFor={`${fieldId}-${option.id}`} className="flex cursor-pointer gap-3 rounded-sm border border-border bg-card p-4 has-checked:border-foreground has-checked:bg-secondary/70">
              <input
                id={`${fieldId}-${option.id}`}
                type="radio"
                name={fieldId}
                value={option.id}
                checked={plan === option.id}
                onChange={() => setPlan(option.id)}
                className="mt-1 size-4 shrink-0 accent-foreground"
              />
              <span className="block min-w-0">
                <span className="block text-base font-semibold">{option.title}</span>
                <span className="mt-2 block">
                  <span className="font-mono text-xl font-medium tabular-nums">{option.price}</span>{" "}
                  <span className="text-xs text-muted-foreground">{copy.period}</span>
                </span>
                <span className="mt-3 block space-y-1 text-xs text-muted-foreground">
                  {option.limits.map(({ label, value }) => <span key={label} className="block">{label} · {value}</span>)}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="min-w-0 border-t border-border pt-4" disabled={pending !== null}>
        <legend className="pr-3 text-sm font-semibold">{copy.chooseProvider}</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          {providers.stripe ? (
            <div className="space-y-2">
              <Button onClick={() => void openCheckout("stripe")} size="lg" className="w-full justify-between rounded-sm">
                <CreditCard aria-hidden />
                {pending === "stripe" ? copy.opening : copy.stripe}
                <ArrowUpRight aria-hidden />
              </Button>
              <p className="font-mono text-sm tabular-nums">{price("stripe")}</p>
              <p className="text-xs leading-5 text-muted-foreground">{copy.stripeMethods}</p>
            </div>
          ) : null}
          {providers.paypal ? (
            <div className="space-y-2">
              <Button onClick={() => void openCheckout("paypal")} variant="outline" size="lg" className="w-full justify-between rounded-sm">
                <Wallet aria-hidden />
                {pending === "paypal" ? copy.opening : copy.paypal}
                <ArrowUpRight aria-hidden />
              </Button>
              <p className="font-mono text-sm tabular-nums">{price("paypal")}</p>
              <p className="text-xs leading-5 text-muted-foreground">{copy.paypalMethods}</p>
            </div>
          ) : null}
        </div>
      </fieldset>
      {providers.stripe && testWallets.length > 0 ? (
        <fieldset className="flex flex-wrap gap-2 border-t border-border pt-3" disabled={pending !== null}>
          <legend className="pr-3 text-sm font-semibold">{copy.sandboxWallet}</legend>
          {testWallets.map((wallet) => (
            <Button key={wallet} type="button" variant="outline" onClick={() => void openCheckout("stripe", wallet)}>
              {copy.wallet[wallet]}
            </Button>
          ))}
        </fieldset>
      ) : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}

export function ConfirmPayPalPayment({ locale, orderId }: { locale: Locale; orderId: string }) {
  const copy = checkoutCopy[locale];
  const router = useRouter();
  const [state, setState] = useState<"ready" | "confirming" | "submitted" | "failed">("ready");

  async function capture() {
    setState("confirming");
    try {
      const response = await fetch("/api/billing/paypal/capture", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      if (!response.ok) throw new Error(copy.captureError);
      setState("submitted");
      router.refresh();
    } catch {
      setState("failed");
      router.refresh();
    }
  }

  return (
    <div className="mt-4 space-y-2">
      <Button
        type="button"
        onClick={() => void capture()}
        disabled={state === "confirming" || state === "submitted"}
        className="rounded-sm"
      >
        {state === "confirming" ? copy.capturing : copy.capture}
      </Button>
      {state === "submitted" ? <p role="status" className="text-sm text-muted-foreground">{copy.captured}</p> : null}
      {state === "failed" ? <p role="alert" className="text-sm text-destructive">{copy.captureError}</p> : null}
    </div>
  );
}
