/**
 * Plan definitions — the single source of truth for both the public pricing
 * page and in-app quota enforcement. Keep prices and limits here only.
 */
import type { OrganizationPlan } from "@/generated/prisma/client";
import type { Locale } from "@/i18n/config";

export type PlanLimits = {
  /** Max active projects in the organization. */
  projects: number;
  /** Diagnosis runs allowed per calendar month. */
  auditsPerMonth: number;
  /** Controlled proof experiments (total). */
  experiments: number;
  /** Member seats. */
  seats: number;
};

export type PlanDefinition = {
  id: OrganizationPlan;
  /** Prepaid 30-day price in USD. A null price is quoted by the operator. */
  priceUsd: number | null;
  limits: PlanLimits;
};

/** Unlimited sentinel — large enough to never bite, still finite for math/UI. */
export const UNLIMITED = 1_000_000;

export const PLANS: Record<OrganizationPlan, PlanDefinition> = {
  free: {
    id: "free",
    priceUsd: 0,
    limits: { projects: 1, auditsPerMonth: 2, experiments: 0, seats: 1 },
  },
  pro: {
    id: "pro",
    priceUsd: 149,
    limits: { projects: 5, auditsPerMonth: 30, experiments: 10, seats: 5 },
  },
  scale: {
    id: "scale",
    priceUsd: 599,
    limits: { projects: 50, auditsPerMonth: 400, experiments: UNLIMITED, seats: 25 },
  },
};

export const PLAN_ORDER: OrganizationPlan[] = ["free", "pro", "scale"];

// Public quotas that are currently enforced in the product.
export const PUBLIC_PLAN_LIMITS = ["projects", "auditsPerMonth"] as const satisfies readonly (keyof PlanLimits)[];

export function getPlanStartHref(locale: Locale, plan: OrganizationPlan = "free") {
  const start = `/${locale}/start`;
  return plan === "free" ? start : `${start}?plan=${plan}`;
}

export function getPlan(plan: OrganizationPlan): PlanDefinition {
  return PLANS[plan] ?? PLANS.free;
}

export function applyLimitOverrides(limits: PlanLimits, overrides: unknown): PlanLimits {
  const values = overrides && typeof overrides === "object" && !Array.isArray(overrides)
    ? overrides as Record<string, unknown>
    : {};
  const value = (key: keyof PlanLimits) => {
    const override = values[key];
    return typeof override === "number" && Number.isSafeInteger(override) && override >= 0 ? override : limits[key];
  };
  return {
    projects: value("projects"),
    auditsPerMonth: value("auditsPerMonth"),
    experiments: value("experiments"),
    seats: value("seats"),
  };
}

/** Localized, presentation-only copy for plan names, use cases, and limits. */
export function getPlanCopy(locale: Locale) {
  const zh = locale === "zh-CN";
  return {
    perMonth: zh ? "/30 天" : "/30 days",
    contact: zh ? "定制报价" : "Custom pricing",
    free: zh ? "免费版" : "Free",
    pro: zh ? "专业版" : "Pro",
    scale: zh ? "规模版" : "Scale",
    taglines: {
      free: zh ? "为一个研究对象建立可复测基线" : "Build a repeatable baseline for one subject",
      pro: zh ? "按周期复测多个项目，检查变动" : "Retest several projects and track changes over time",
      scale: zh ? "为客户或产品组合安排更多诊断" : "Run more audits across a client or product portfolio",
    } as Record<OrganizationPlan, string>,
    limitLabels: {
      projects: zh ? "在用项目" : "Active projects",
      auditsPerMonth: zh ? "每月诊断次数" : "Audits / month",
      experiments: zh ? "受控实验" : "Proof experiments",
      seats: zh ? "成员席位" : "Seats",
    } as Record<keyof PlanLimits, string>,
  };
}

export function formatLimit(value: number, locale: Locale): string {
  if (value >= UNLIMITED) return locale === "zh-CN" ? "无限" : "Unlimited";
  return String(value);
}
