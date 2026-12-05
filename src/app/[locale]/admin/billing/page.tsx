import Link from "next/link";

import { WorkspaceHeading } from "@/components/layout/workspace-heading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { normalizeLocale, type Locale } from "@/i18n/config";
import { requireAdminPageSession } from "@/server/auth/session";
import {
  billingOperationsFilter,
  billingOrderStatuses,
  formatBillingMoney,
  getBillingOperations,
} from "@/server/billing/operations";
import { getPlanCopy } from "@/server/billing/plans";
import { isDatabaseConfigured } from "@/server/db";

export const dynamic = "force-dynamic";

type Search = Record<string, string | string[] | undefined>;
type Operations = Awaited<ReturnType<typeof getBillingOperations>>;
const zero = BigInt(0);
const selectClass = "h-9 w-full rounded-md border border-border bg-background px-2.5 text-sm text-foreground";

const copy = {
  "zh-CN": {
    title: "财务与经营",
    intro: "查看订单、收款、退款和同期产品使用数据。",
    period: "统计周期",
    days: (days: number) => `近 ${days} 天`,
    mode: "支付环境",
    live: "正式",
    test: "沙盒",
    orderStatus: "订单状态",
    all: "全部",
    filter: "更新筛选",
    usage: "查看 AI 用量日志",
    configuration: "连接数据库后可查询账本和经营数据。",
    cash: "资金变动",
    cashDescription: "按流水发生时间统计，币种分别汇总。净收款扣除退款与撤销，尚未扣除支付平台费用。",
    noMovements: "所选时间和支付环境内暂无资金流水。",
    collected: "已收款",
    refunded: "退款",
    reversed: "撤销",
    net: "净收款",
    inflow: "流入",
    outflow: "流出",
    daily: "逐日流水",
    date: "日期",
    orders: "订单",
    orderDescription: "按下单时间筛选。状态和累计退回金额为当前记录。",
    cohort: "选定期间的付款转化",
    cohortDescription: "以期间内创建的订单为分母，按订单是否曾确认收款计算。",
    started: "创建订单",
    paidOrders: "曾收款订单",
    conversion: "付款转化率",
    order: "订单编号",
    returned: "累计退回",
    organization: "组织与套餐",
    provider: "渠道",
    amount: "订单金额",
    paid: "收款时间",
    created: "下单时间",
    providerConsole: "支付平台",
    noOrders: "所选筛选条件下暂无订单。",
    previous: "上一页",
    next: "下一页",
    page: (page: number) => `第 ${page} 页`,
    activity: "产品使用",
    activityDescription: "下列指标按同一日期范围统计，覆盖整个产品。",
    signups: "新增客户账号",
    projects: "新建项目",
    runs: "完成采样",
    aiCalls: "AI 调用",
    modelCost: "模型成本估算",
    status: {
      pending: "待付款",
      failed: "失败",
      paid: "已付款",
      partially_refunded: "部分退款",
      refunded: "已退款",
      disputed: "争议处理中",
    },
  },
  en: {
    title: "Billing and operations",
    intro: "Review orders, payments, refunds, and product activity over the same period.",
    period: "Date range",
    days: (days: number) => `Last ${days} days`,
    mode: "Payment environment",
    live: "Live",
    test: "Sandbox",
    orderStatus: "Order status",
    all: "All statuses",
    filter: "Apply filters",
    usage: "View AI usage logs",
    configuration: "Connect the database to view the billing ledger and product activity.",
    cash: "Payment activity",
    cashDescription: "Movements are reported on the day they occurred and grouped by currency. Net receipts deduct refunds and reversals before processor fees.",
    noMovements: "There are no movements for the selected period and environment.",
    collected: "Collected",
    refunded: "Refunds",
    reversed: "Reversals",
    net: "Net receipts",
    inflow: "Inflow",
    outflow: "Outflow",
    daily: "Daily movements",
    date: "Date",
    orders: "Orders",
    orderDescription: "Filtered by order creation date. Status and cumulative returned amounts reflect the latest record.",
    cohort: "Payment conversion for the selected period",
    cohortDescription: "Calculated from orders created in this period that have ever had a confirmed payment.",
    started: "Orders created",
    paidOrders: "Orders ever paid",
    conversion: "Payment conversion",
    order: "Order ID",
    returned: "Total returned",
    organization: "Organization and plan",
    provider: "Provider",
    amount: "Order amount",
    paid: "Paid at",
    created: "Created at",
    providerConsole: "Provider dashboard",
    noOrders: "There are no orders matching these filters.",
    previous: "Previous",
    next: "Next",
    page: (page: number) => `Page ${page}`,
    activity: "Product activity",
    activityDescription: "These totals cover the entire product over the selected date range.",
    signups: "New customer accounts",
    projects: "New projects",
    runs: "Completed sampling runs",
    aiCalls: "AI calls",
    modelCost: "Estimated model cost",
    status: {
      pending: "Pending",
      failed: "Failed",
      paid: "Paid",
      partially_refunded: "Partially refunded",
      refunded: "Refunded",
      disputed: "Disputed",
    },
  },
} satisfies Record<Locale, object>;

export default async function AdminBillingPage({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Search>;
}) {
  const { locale: rawLocale } = await params;
  const locale = normalizeLocale(rawLocale);
  await requireAdminPageSession(locale);
  const text = copy[locale];
  const query = billingOperationsFilter(await searchParams);
  const data = isDatabaseConfigured() ? await getBillingOperations(query) : null;
  const day = new Intl.DateTimeFormat(locale, { timeZone: "UTC", dateStyle: "medium" });
  const period = `${day.format(query.from)} – ${day.format(query.to)} (UTC)`;
  const number = new Intl.NumberFormat(locale);
  const href = (page: number, status = query.status) => `?${new URLSearchParams({
    days: String(query.days), mode: query.mode, status, page: String(page),
  })}#billing-orders`;

  return (
    <div className="space-y-8">
      <WorkspaceHeading
        title={text.title}
        description={text.intro}
        action={<Button asChild variant="outline"><Link href={`/${locale}/admin/usage`}>{text.usage}</Link></Button>}
      />
      {!data ? <p className="text-muted-foreground">{text.configuration}</p> : (
        <>
          <form className="flex flex-wrap items-end gap-3" method="get">
            <label className="flex min-w-28 flex-col gap-1.5 text-sm">
              {text.period}
              <select className={selectClass} name="days" defaultValue={query.days}>
                {[7, 30, 90].map((days) => <option key={days} value={days}>{text.days(days)}</option>)}
              </select>
            </label>
            <label className="flex min-w-28 flex-col gap-1.5 text-sm">
              {text.mode}
              <select className={selectClass} name="mode" defaultValue={query.mode}>
                <option value="live">{text.live}</option>
                <option value="test">{text.test}</option>
              </select>
            </label>
            <label className="flex min-w-28 flex-col gap-1.5 text-sm">
              {text.orderStatus}
              <select className={selectClass} name="status" defaultValue={query.status}>
                <option value="all">{text.all}</option>
                {billingOrderStatuses.map((status) => <option key={status} value={status}>{text.status[status]}</option>)}
              </select>
            </label>
            <Button type="submit">{text.filter}</Button>
          </form>

          <section className="space-y-4" aria-labelledby="billing-cash">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="billing-cash" className="text-xl font-semibold">{text.cash}</h2>
                <Badge variant={query.mode === "test" ? "secondary" : "outline"}>{text[query.mode]}</Badge>
              </div>
              <p className="text-sm text-muted-foreground">{text.cashDescription}</p>
              <p className="text-xs font-mono text-muted-foreground">{period}</p>
            </div>
            {data.currencies.length === 0 ? <p className="rounded-md border border-border p-4 text-sm text-muted-foreground">{text.noMovements}</p> : (
              data.currencies.map((currency) => <CurrencyReport key={currency.currency} locale={locale} totals={currency} dates={data.dates} />)
            )}
          </section>

          <section className="space-y-4" aria-labelledby="billing-orders">
            <div className="space-y-2">
              <h2 id="billing-orders" className="text-xl font-semibold">{text.orders}</h2>
              <p className="text-sm text-muted-foreground">{text.orderDescription}</p>
            </div>
            <div className="space-y-2">
              <h3 className="text-sm font-medium">{text.cohort}</h3>
              <p className="text-xs text-muted-foreground">{text.cohortDescription}</p>
              <dl className="grid grid-cols-3 gap-2 rounded-md border border-border p-3">
                {([
                  [text.started, number.format(data.cohort.started)],
                  [text.paidOrders, number.format(data.cohort.paid)],
                  [text.conversion, data.cohort.started > zero ? new Intl.NumberFormat(locale, {
                    style: "percent", maximumFractionDigits: 1,
                  }).format(Number(data.cohort.paid) / Number(data.cohort.started)) : "—"],
                ] as const).map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="mt-1 break-words font-mono tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
              {billingOrderStatuses.map((status) => (
                <div key={status} className="min-w-0 rounded-md border border-border p-3">
                  <dt className="text-xs text-muted-foreground"><Link className="underline underline-offset-4" href={href(1, status)} aria-current={status === query.status ? "true" : undefined}>{text.status[status]}</Link></dt>
                  <dd className="mt-1 font-mono tabular-nums">{number.format(data.orderCounts.get(status) ?? zero)}</dd>
                </div>
              ))}
            </dl>
            <OrderTable orders={data.orders} locale={locale} mode={query.mode} />
            {(query.page > 1 || data.hasNext) ? (
              <nav aria-label={text.orders} className="flex flex-wrap items-center gap-3">
                {query.page > 1 ? <Button asChild variant="outline" size="sm"><Link href={href(query.page - 1)}>{text.previous}</Link></Button> : null}
                <span className="text-sm text-muted-foreground">{text.page(query.page)}</span>
                {data.hasNext ? <Button asChild variant="outline" size="sm"><Link href={href(query.page + 1)}>{text.next}</Link></Button> : null}
              </nav>
            ) : null}
          </section>

          <section className="space-y-4" aria-labelledby="billing-activity">
            <div className="space-y-2">
              <h2 id="billing-activity" className="text-xl font-semibold">{text.activity}</h2>
              <p className="text-sm text-muted-foreground">{text.activityDescription}</p>
            </div>
            <ActivitySummary activity={data.activity} locale={locale} />
          </section>
        </>
      )}
    </div>
  );
}

function CurrencyReport({ totals, dates, locale }: {
  totals: Operations["currencies"][number];
  dates: string[];
  locale: Locale;
}) {
  const text = copy[locale];
  const money = (amount: bigint) => formatBillingMoney(amount, totals.currency, locale);
  const daily = dates.map((day) => ({ day, ...(totals.byDate.get(day) ?? { in: zero, out: zero }) }));
  const peak = daily.reduce((max, row) => {
    const total = row.in > row.out ? row.in : row.out;
    return total > max ? total : max;
  }, BigInt(1));
  const barHeight = (amount: bigint) => amount === zero ? "0%" : `${Math.max(2, Number(amount * BigInt(1000) / peak) / 10)}%`;
  const dailyRows = daily.filter((row) => row.in !== zero || row.out !== zero);

  return (
    <Card>
      <CardHeader><h3 className="font-mono font-semibold">{totals.currency}</h3></CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {([
            [text.collected, totals.collected], [text.refunded, totals.refunded],
            [text.reversed, totals.reversed], [text.net, totals.net],
          ] as const).map(([label, value]) => (
            <div key={label} className="min-w-0 border-l border-border pl-3">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-1 break-words font-mono text-base font-semibold tabular-nums">{money(value)}</dd>
            </div>
          ))}
        </dl>
        <div aria-hidden className="space-y-2">
          <div className="grid h-20 gap-px border-b border-border" style={{ gridTemplateColumns: `repeat(${dates.length}, minmax(0, 1fr))` }}>
            {daily.map((row) => (
              <div key={row.day} title={`${row.day} · ${text.inflow} ${money(row.in)} · ${text.outflow} ${money(row.out)}`} className="flex min-w-0 items-end gap-px">
                <span className="min-w-0 flex-1 bg-foreground/75" style={{ height: barHeight(row.in) }} />
                <span className="min-w-0 flex-1 bg-amber-500/70" style={{ height: barHeight(row.out) }} />
              </div>
            ))}
          </div>
          <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
            <span className="font-mono">{dates[0]}</span>
            <div className="flex flex-wrap gap-3">
              <span className="inline-flex items-center gap-1.5"><i className="size-2 bg-foreground/75" />{text.inflow}</span>
              <span className="inline-flex items-center gap-1.5"><i className="size-2 bg-amber-500/70" />{text.outflow}</span>
            </div>
            <span className="font-mono">{dates.at(-1)}</span>
          </div>
        </div>
        <details className="border-t border-border pt-3">
          <summary className="cursor-pointer text-sm font-medium">{text.daily}</summary>
          <Table className="mt-2">
            <caption className="sr-only">{totals.currency} · {text.daily}</caption>
            <TableHeader><TableRow>
              <TableHead>{text.date}</TableHead><TableHead>{text.inflow}</TableHead><TableHead>{text.outflow}</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {dailyRows.map((row) => (
                <TableRow key={row.day}>
                  <TableCell className="font-mono">{row.day}</TableCell>
                  <TableCell className="font-mono">{money(row.in)}</TableCell>
                  <TableCell className="font-mono">{money(row.out)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </details>
      </CardContent>
    </Card>
  );
}

function OrderTable({ orders, locale, mode }: {
  orders: Operations["orders"];
  locale: Locale;
  mode: "live" | "test";
}) {
  const text = copy[locale];
  const plans = getPlanCopy(locale);
  const time = new Intl.DateTimeFormat(locale, { timeZone: "UTC", dateStyle: "short", timeStyle: "short" });

  if (!orders.length) return <p className="rounded-md border border-border p-4 text-sm text-muted-foreground">{text.noOrders}</p>;

  return (
    <Card className="py-0">
      <Table className="min-w-[740px]">
        <caption className="sr-only">{text.orders}</caption>
        <TableHeader><TableRow>
          <TableHead>{text.created} (UTC)</TableHead><TableHead>{text.organization}</TableHead>
          <TableHead>{text.orderStatus}</TableHead><TableHead>{text.provider}</TableHead>
          <TableHead>{text.amount}</TableHead><TableHead>{text.order}</TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {orders.map((order) => {
            const provider = order.provider === "stripe" ? "Stripe" : "PayPal";
            const dashboard = order.provider === "stripe"
              ? `https://dashboard.stripe.com${mode === "test" ? "/test" : ""}/payments${/^pi_[a-zA-Z0-9]+$/.test(order.providerPaymentId ?? "") ? `/${order.providerPaymentId}` : ""}`
              : `https://www.${mode === "test" ? "sandbox." : ""}paypal.com/businessmanage/transactions`;
            const tone = order.status === "failed" || order.status === "disputed"
              ? "destructive" : order.status === "paid" ? "default" : "outline";
            return (
              <TableRow key={order.id}>
                <TableCell className="font-mono text-xs">
                  <time dateTime={order.createdAt.toISOString()}>{time.format(order.createdAt)}</time>
                  {order.paidAt ? <p className="mt-1 text-muted-foreground"><time dateTime={order.paidAt.toISOString()}>{text.paid} · {time.format(order.paidAt)}</time></p> : null}
                </TableCell>
                <TableCell className="max-w-52 whitespace-normal">
                  {order.organization.name}
                  <p className="mt-1 text-xs text-muted-foreground">{plans[order.plan]}</p>
                </TableCell>
                <TableCell><Badge variant={tone}>{text.status[order.status]}</Badge></TableCell>
                <TableCell>
                  <a className="underline underline-offset-4" aria-label={`${provider} · ${text.providerConsole}`} href={dashboard} rel="noreferrer" target="_blank">{provider}</a>
                  {order.paymentMethod ? <p className="mt-1 text-xs text-muted-foreground">{order.paymentMethod}</p> : null}
                </TableCell>
                <TableCell className="font-mono tabular-nums">
                  {formatBillingMoney(order.amountMinor, order.currency, locale)}
                  <span className="ms-1 text-xs text-muted-foreground">{order.currency.toUpperCase()}</span>
                  {order.refundedMinor > 0 ? <p className="mt-1 text-xs text-muted-foreground">{text.returned} · {formatBillingMoney(order.refundedMinor, order.currency, locale)}</p> : null}
                </TableCell>
                <TableCell className="font-mono text-xs">{order.id}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}

function ActivitySummary({ activity, locale }: { activity: Operations["activity"]; locale: Locale }) {
  const text = copy[locale];
  const number = new Intl.NumberFormat(locale);
  const dollars = new Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 4 });
  const metrics = [
    [text.signups, number.format(activity.accounts)],
    [text.projects, number.format(activity.projects)],
    [text.runs, number.format(activity.runs)],
    [text.aiCalls, number.format(activity.aiCalls)],
    [text.modelCost, activity.modelCostUsd === null ? "—" : dollars.format(activity.modelCostUsd)],
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      {metrics.map(([label, value]) => (
        <div key={label} className="min-w-0 rounded-md border border-border p-4">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-2 break-words font-mono text-lg tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
