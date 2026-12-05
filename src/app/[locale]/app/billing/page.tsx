import Link from "next/link";
import { redirect } from "next/navigation";

import { selectBillingReturn, type BillingReturnQuery } from "@/components/billing/billing-return";
import { ConfirmPayPalPayment, CustomerCheckout, type PaidBillingPlan } from "@/components/billing/customer-checkout";
import { WorkspaceHeading } from "@/components/layout/workspace-heading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatusCallout } from "@/components/ui/status-callout";
import type { BillingOrder, BillingOrderStatus } from "@/generated/prisma/client";
import { normalizeLocale, type Locale } from "@/i18n/config";
import { isOperatorRole } from "@/server/auth/roles";
import { requirePageSession } from "@/server/auth/session";
import { billingActor, getBillingPage } from "@/server/billing/checkout-service";
import { formatLimit, getPlanCopy, PLANS, PUBLIC_PLAN_LIMITS } from "@/server/billing/plans";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<BillingReturnQuery>;
};

const billingCopy = {
  "zh-CN": {
    title: "套餐与账单",
    description: "为当前组织购买 30 天服务、查看付款状态和退款记录。",
    currentPlan: "当前套餐",
    validUntil: "有效期至",
    unspecifiedExpiry: "现有组织套餐",
    purchase: "购买或续期",
    oneTime: "一次付款购买 30 天，无自动续费。付款经支付渠道确认后，系统开通对应套餐。",
    noOrganization: "当前账号没有可用的客户组织。",
    workbench: "返回工作台",
    readOnly: "只有组织所有者可以购买或续期。当前账号可以查看账单记录。",
    unavailableTitle: "暂未开放在线付款",
    unavailable: "当前部署还未配置支付渠道。请联系部署方开通套餐。",
    testTitle: "当前为沙盒支付",
    testMessage: "沙盒订单只开通沙盒权益，正式套餐和用量额度保持独立。",
    sandboxPlan: "沙盒套餐",
    returned: "已从收银台返回",
    processing: "付款正在确认。收到支付渠道的回执后，系统会更新订单状态。",
    completePayPal: "请点击下方按钮，提交已在 PayPal 批准的付款。",
    currentStatus: "当前订单状态",
    history: "订单记录",
    historyEmpty: "当前组织还没有订单。",
    date: "时间（UTC）",
    item: "套餐",
    provider: "渠道",
    total: "金额",
    status: "状态",
    environment: "环境",
    test: "沙盒",
    live: "正式",
    refund: "已退",
    refresh: "刷新订单状态",
    statuses: {
      pending: "待确认",
      failed: "未完成",
      paid: "已支付",
      partially_refunded: "部分退款",
      refunded: "已退款",
      disputed: "拒付",
    },
  },
  en: {
    title: "Plan & billing",
    description: "Buy 30 days of access for this organization and review payments and refunds.",
    currentPlan: "Current plan",
    validUntil: "Access through",
    unspecifiedExpiry: "Existing organization plan",
    purchase: "Buy or renew",
    oneTime: "Each payment buys 30 days of access. There is no automatic renewal. The plan activates when the provider confirms payment.",
    noOrganization: "This account has no active customer organization.",
    workbench: "Return to workspace",
    readOnly: "Organization owners can purchase or renew. This account can view the order history.",
    unavailableTitle: "Online checkout unavailable",
    unavailable: "This deployment has no payment provider configured. Contact the deployment owner to activate a plan.",
    testTitle: "Sandbox checkout",
    testMessage: "Sandbox orders activate access in the sandbox ledger. Live plans and usage quotas are separate.",
    sandboxPlan: "Sandbox plan",
    returned: "Returned from checkout",
    processing: "The provider is confirming payment. The order updates when its receipt arrives.",
    completePayPal: "Submit the payment you approved in PayPal using the button below.",
    currentStatus: "Current order status",
    history: "Order history",
    historyEmpty: "This organization has no orders yet.",
    date: "Date (UTC)",
    item: "Plan",
    provider: "Provider",
    total: "Amount",
    status: "Status",
    environment: "Environment",
    test: "Sandbox",
    live: "Live",
    refund: "Refunded",
    refresh: "Refresh order status",
    statuses: {
      pending: "Pending",
      failed: "Incomplete",
      paid: "Paid",
      partially_refunded: "Partially refunded",
      refunded: "Refunded",
      disputed: "Reversed",
    },
  },
} as const;

const statusVariants = {
  pending: "secondary",
  failed: "destructive",
  paid: "default",
  partially_refunded: "outline",
  refunded: "outline",
  disputed: "destructive",
} as const satisfies Record<BillingOrderStatus, string>;

const providerName = { stripe: "Stripe", paypal: "PayPal" } as const;

function amount(minor: number, currency: string, locale: Locale) {
  return new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "code" }).format(minor / 100);
}

export default async function BillingPage({ params, searchParams }: PageProps) {
  const [{ locale: rawLocale }, query] = await Promise.all([params, searchParams]);
  const locale = normalizeLocale(rawLocale);
  const copy = billingCopy[locale];
  const session = await requirePageSession(locale);
  if (isOperatorRole(session.role)) redirect(`/${locale}/admin/billing`);
  const organization = session.activeOrganization;

  if (!organization || organization.type !== "customer") {
    return (
      <div className="space-y-5">
        <WorkspaceHeading title={copy.title} description={copy.description} />
        <p className="text-sm text-muted-foreground">{copy.noOrganization}</p>
        <Button variant="outline" asChild><Link href={`/${locale}/app/projects`}>{copy.workbench}</Link></Button>
      </div>
    );
  }

  const canPurchase = billingActor(session) !== null;
  const { orders, providers, mode, effective, sandbox, prices, testWallets } = await getBillingPage(organization.id);
  const planCopy = getPlanCopy(locale);
  const chosenPlan: PaidBillingPlan = query.plan === "scale" ? "scale" : "pro";
  const purchasablePlans = (["pro", "scale"] as const).flatMap((id) => {
    const definition = PLANS[id];
    if (definition.priceUsd === null) return [];
    const quoted = new Set<string>();
    if (providers.stripe && prices.stripe) quoted.add(amount(prices.stripe.amounts[id], prices.stripe.currency, locale));
    if (providers.paypal && prices.paypal) quoted.add(amount(prices.paypal.amounts[id], prices.paypal.currency, locale));
    return [{
      id,
      title: planCopy[id],
      price: Array.from(quoted).join(" / ") || amount(definition.priceUsd * 100, "USD", locale),
      limits: PUBLIC_PLAN_LIMITS.map((limit) => ({
        label: planCopy.limitLabels[limit],
        value: formatLimit(definition.limits[limit], locale),
      })),
    }];
  });
  const checkoutReturn = selectBillingReturn(orders, query, { canPurchase, paypalConfigured: providers.paypal, activeMode: mode });
  const canOpenCheckout = mode !== null && (providers.stripe || providers.paypal);
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

  return (
    <div className="min-w-0 space-y-6">
      <WorkspaceHeading title={copy.title} description={copy.description} eyebrow={organization.name} />
      <section aria-label={copy.currentPlan} className="rounded-sm border border-border bg-card px-5 py-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <h2 className="text-sm text-muted-foreground">{copy.currentPlan}</h2>
          <p className="text-lg font-semibold">{planCopy[effective.plan]}</p>
          {effective.activeUntil ? (
            <p className="text-sm text-muted-foreground">
              {copy.validUntil} <time dateTime={effective.activeUntil.toISOString()}>{dateFormat.format(effective.activeUntil)} UTC</time>
            </p>
          ) : effective.plan !== "free" ? <p className="text-sm text-muted-foreground">{copy.unspecifiedExpiry}</p> : null}
        </div>
      </section>
      {mode === "test" ? <StatusCallout title={copy.testTitle} message={copy.testMessage} /> : null}
      {sandbox ? (
        <section aria-label={copy.sandboxPlan} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-sm border border-border bg-card px-5 py-4">
          <h2 className="text-sm text-muted-foreground">{copy.sandboxPlan}</h2>
          <p className="text-base font-semibold">{planCopy[sandbox.plan]}</p>
          {sandbox.activeUntil ? (
            <p className="text-sm text-muted-foreground">
              {copy.validUntil} <time dateTime={sandbox.activeUntil.toISOString()}>{dateFormat.format(sandbox.activeUntil)} UTC</time>
            </p>
          ) : null}
        </section>
      ) : null}
      {checkoutReturn ? (
        <section aria-label={copy.returned} className="rounded-sm border border-border bg-card p-5">
          <h2 className="text-base font-semibold">{copy.returned}</h2>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {copy.currentStatus}
            <Badge variant={statusVariants[checkoutReturn.order.status]}>{copy.statuses[checkoutReturn.order.status]}</Badge>
          </p>
          {!checkoutReturn.cancelled && checkoutReturn.order.status === "pending" ? (
            <>
              <p className="mt-2 text-sm text-muted-foreground">{checkoutReturn.canCapture ? copy.completePayPal : copy.processing}</p>
              {checkoutReturn.canCapture
                ? <ConfirmPayPalPayment locale={locale} orderId={checkoutReturn.order.id} />
                : <Button variant="outline" className="mt-3 rounded-sm" asChild><a href={`?order=${encodeURIComponent(checkoutReturn.order.id)}&result=success`}>{copy.refresh}</a></Button>}
            </>
          ) : null}
        </section>
      ) : null}

      {!canPurchase ? <p className="text-sm text-muted-foreground">{copy.readOnly}</p> : !canOpenCheckout ? (
        <StatusCallout title={copy.unavailableTitle} message={copy.unavailable} />
      ) : (
        <section className="space-y-5 rounded-sm border border-border bg-background p-4 sm:p-5" aria-labelledby="billing-purchase">
          <header>
            <h2 className="text-lg font-semibold" id="billing-purchase">{copy.purchase}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{copy.oneTime}</p>
          </header>
          <CustomerCheckout locale={locale} selectedPlan={chosenPlan} plans={purchasablePlans} providers={providers} prices={prices} testWallets={testWallets} />
        </section>
      )}
      <section className="min-w-0 rounded-sm border border-border bg-card" aria-labelledby="billing-history">
        <h2 id="billing-history" className="border-b border-border px-4 py-3 text-base font-semibold sm:px-5">{copy.history}</h2>
        {orders.length ? (
          <OrderTable orders={orders} locale={locale} dateFormat={dateFormat} />
        ) : <p className="px-4 py-5 text-sm text-muted-foreground sm:px-5">{copy.historyEmpty}</p>}
      </section>
    </div>
  );
}

function OrderTable({ orders, locale, dateFormat }: { orders: BillingOrder[]; locale: Locale; dateFormat: Intl.DateTimeFormat }) {
  const copy = billingCopy[locale];
  const plans = getPlanCopy(locale);
  return (
    <div className="overflow-x-auto rounded-b-sm" tabIndex={0} role="region" aria-labelledby="billing-history">
      <table className="w-full min-w-[38rem] text-start text-sm">
        <thead className="border-b border-border bg-secondary text-xs text-muted-foreground">
          <tr>{[copy.date, copy.item, copy.provider, copy.total, copy.status, copy.environment].map((label) => (
            <th scope="col" key={label} className="px-4 py-2.5 text-start font-medium">{label}</th>
          ))}</tr>
        </thead>
        <tbody className="divide-y divide-border">
          {orders.map((order) => (
            <tr key={order.id}>
              <td className="px-4 py-3">
                <time dateTime={order.createdAt.toISOString()}>{dateFormat.format(order.createdAt)}</time>
                <p className="mt-1 inline-block max-w-[12rem] truncate font-mono text-xs text-muted-foreground" title={order.id}>{order.id}</p>
              </td>
              <td className="px-4 py-3">{plans[order.plan]}</td>
              <td className="px-4 py-3">
                {providerName[order.provider]}
                {order.paymentMethod ? <p className="mt-1 text-xs text-muted-foreground">{order.paymentMethod.replaceAll("_", " ")}</p> : null}
              </td>
              <td className="px-4 py-3 font-mono tabular-nums">
                {amount(order.amountMinor, order.currency, locale)}
                {order.refundedMinor > 0 ? <p className="mt-1 text-xs text-muted-foreground">{copy.refund} {amount(order.refundedMinor, order.currency, locale)}</p> : null}
              </td>
              <td className="px-4 py-3"><Badge variant={statusVariants[order.status]}>{copy.statuses[order.status]}</Badge></td>
              <td className="px-4 py-3"><Badge variant="outline">{copy[order.mode]}</Badge></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
