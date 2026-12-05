import type { Locale } from "@/i18n/config";
import { getPrisma } from "@/server/db";

export const billingOrderStatuses = [
  "pending", "failed", "paid", "partially_refunded", "refunded", "disputed",
] as const;

type BillingOrderStatus = typeof billingOrderStatuses[number];
type Query = Record<string, string | string[] | undefined>;

const zero = BigInt(0);
const dayMs = 24 * 60 * 60 * 1000;
const pageSize = 25;
const maxPage = 400;

export function billingOperationsFilter(query: Query, now = new Date()) {
  const days = query.days === "7" ? 7 : query.days === "90" ? 90 : 30;
  const mode = query.mode === "test" ? "test" : "live";
  const status = billingOrderStatuses.find((value) => value === query.status) ?? "all";
  const requestedPage = typeof query.page === "string" && /^\d{1,3}$/.test(query.page) ? Number(query.page) : 1;
  const page = requestedPage > 0 && requestedPage <= maxPage ? requestedPage : 1;
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - days + 1));

  return { days, mode, status, page, from, to: now } as const;
}

type MovementRow = {
  day: string;
  currency: string;
  kind: "charge" | "refund" | "reversal";
  totalMinor: bigint;
};

type MovementTotals = {
  currency: string;
  collected: bigint;
  refunded: bigint;
  reversed: bigint;
  net: bigint;
  byDate: Map<string, { in: bigint; out: bigint }>;
};

type OrderCountRow = { status: BillingOrderStatus; count: bigint; paid: bigint };

export function summarizeBillingOrders(rows: OrderCountRow[]) {
  const orderCounts = new Map<BillingOrderStatus, bigint>();
  let started = zero;
  let paid = zero;

  for (const row of rows) {
    orderCounts.set(row.status, row.count);
    started += row.count;
    paid += row.paid;
  }

  return { orderCounts, cohort: { started, paid } };
}

export function summarizeBillingMovements(rows: MovementRow[]): MovementTotals[] {
  const groups = new Map<string, MovementTotals>();

  for (const row of rows) {
    const currency = row.currency.toUpperCase();
    const group = groups.get(currency) ?? {
      currency, collected: zero, refunded: zero, reversed: zero, net: zero, byDate: new Map(),
    };
    const date = group.byDate.get(row.day) ?? { in: zero, out: zero };

    if (row.kind === "charge") {
      group.collected += row.totalMinor;
      date.in += row.totalMinor;
    } else {
      if (row.kind === "refund") group.refunded += row.totalMinor;
      else group.reversed += row.totalMinor;
      date.out += row.totalMinor;
    }

    group.net = group.collected - group.refunded - group.reversed;
    group.byDate.set(row.day, date);
    groups.set(currency, group);
  }

  return [...groups.values()].sort((left, right) => left.currency.localeCompare(right.currency));
}

export function formatBillingMoney(amountMinor: bigint | number, currency: string, locale: Locale): string {
  const money = new Intl.NumberFormat(locale, { style: "currency", currency });
  const exponent = money.resolvedOptions().maximumFractionDigits ?? 2;
  const scale = BigInt(10) ** BigInt(exponent);
  const amount = BigInt(amountMinor);
  const units = amount / scale;
  const minor = (amount < zero ? -amount : amount) % scale;
  const fraction = minor.toString().padStart(exponent, "0");

  return money.formatToParts(amount < zero && units === zero ? -0 : units)
    .map((part) => part.type === "fraction" ? fraction : part.value).join("");
}

export async function getBillingOperations(query: ReturnType<typeof billingOperationsFilter>) {
  const prisma = getPrisma();
  const { mode, status, page, from, to, days } = query;
  const period = { gte: from, lte: to };
  const [movements, orderRows, orderCounts, accounts, projects, runs, usage] = await Promise.all([
    prisma.$queryRaw<MovementRow[]>`
      SELECT to_char(occurred_at, 'YYYY-MM-DD') AS day, currency, kind::text AS kind,
             sum(amount_minor)::bigint AS "totalMinor"
      FROM billing_movements
      WHERE mode = ${mode}::"BillingMode"
        AND occurred_at >= (${from.toISOString()}::timestamptz AT TIME ZONE 'UTC')
        AND occurred_at <= (${to.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      GROUP BY 1, 2, 3
    `,
    prisma.billingOrder.findMany({
      where: {
        mode,
        status: status === "all" ? undefined : status,
        createdAt: period,
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize + 1,
      select: {
        id: true,
        organization: { select: { name: true } },
        plan: true,
        provider: true,
        status: true,
        amountMinor: true,
        currency: true,
        refundedMinor: true,
        paymentMethod: true,
        paidAt: true,
        createdAt: true,
        providerPaymentId: true,
      },
    }),
    prisma.$queryRaw<OrderCountRow[]>`
      SELECT status::text AS status, count(*) AS count, count(paid_at) AS paid
      FROM billing_orders
      WHERE mode = ${mode}::"BillingMode"
        AND created_at >= (${from.toISOString()}::timestamptz AT TIME ZONE 'UTC')
        AND created_at <= (${to.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      GROUP BY 1
    `,
    prisma.user.count({ where: {
      createdAt: period,
      role: { in: ["customer_owner", "customer_member", "customer_viewer"] },
    } }),
    prisma.project.count({ where: { createdAt: period } }),
    prisma.samplingRun.count({ where: { status: "completed", completedAt: period } }),
    prisma.aIUsageLog.aggregate({
      where: { createdAt: period },
      _sum: { costUsd: true },
      _count: { _all: true },
    }),
  ]);

  return {
    currencies: summarizeBillingMovements(movements),
    dates: Array.from({ length: days }, (_, index) => new Date(from.getTime() + index * dayMs).toISOString().slice(0, 10)),
    orders: orderRows.slice(0, pageSize),
    ...summarizeBillingOrders(orderCounts),
    hasNext: orderRows.length > pageSize && page < maxPage,
    activity: { accounts, projects, runs, aiCalls: usage._count._all, modelCostUsd: usage._sum.costUsd },
  };
}
