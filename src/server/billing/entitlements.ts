import type { OrganizationPlan, Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/server/db";
import { grantingStatuses } from "./payment-policy";
import type { BillingMode } from "./payment-gateway";

type Base = { id: string; plan: OrganizationPlan; planRenewsAt: Date | null };
const rank: Record<OrganizationPlan, number> = { free: 0, pro: 1, scale: 2 };

async function resolveEntitlement(
  mode: BillingMode,
  organization: Base,
  db: Pick<Prisma.TransactionClient, "billingOrder"> = getPrisma(),
  now = new Date(),
) {
  const grants = await db.billingOrder.findMany({
    where: {
      organizationId: organization.id, mode, status: { in: grantingStatuses },
      grantFrom: { lte: now }, grantUntil: { gt: now },
    },
    select: { plan: true, grantUntil: true },
  });
  return grants.reduce((active, grant) => {
    if (rank[grant.plan] > rank[active.plan]
      || (grant.plan === active.plan && active.activeUntil
        && (grant.grantUntil?.getTime() ?? 0) > active.activeUntil.getTime())) {
      return { plan: grant.plan, activeUntil: grant.grantUntil };
    }
    return active;
  }, { plan: organization.plan, activeUntil: organization.planRenewsAt });
}

export function resolveBillingEntitlement(organization: Base, db?: Pick<Prisma.TransactionClient, "billingOrder">, now?: Date) {
  return resolveEntitlement("live", organization, db, now);
}

export function resolveSandboxBillingEntitlement(organizationId: string, db?: Pick<Prisma.TransactionClient, "billingOrder">, now?: Date) {
  return resolveEntitlement("test", { id: organizationId, plan: "free", planRenewsAt: null }, db, now);
}
