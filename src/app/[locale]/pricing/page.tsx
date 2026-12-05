import Link from "next/link";
import type { Metadata } from "next";

import { PublicAction, PublicIntro, PublicPage } from "@/components/marketing/public-page";
import styles from "@/components/marketing/public-page.module.css";
import { normalizeLocale, type Locale } from "@/i18n/config";
import { formatLimit, getPlan, getPlanCopy, getPlanStartHref, PLAN_ORDER, PUBLIC_PLAN_LIMITS } from "@/server/billing/plans";

export const dynamic = "force-static";

type PageProps = {
  params: Promise<{ locale: string }>;
};

const copy = {
  "zh-CN": {
    label: "定价",
    title: "按研究规模选择审计方案",
    body: "按项目数量和每月完整诊断次数选择套餐。免费版可直接注册，付费版按 30 天购买。",
    actions: { free: "开始免费审计", pro: "查看专业版开通方式", scale: "查看规模版开通方式" },
    sharedHeading: "从模型回答追溯证据",
    shared: "每次审计将模型回答、语义词图、研究机会和对应样本集中到同一项目。通过固定观察条件，可以比较不同采样批次的变化。",
    methodology: "查看研究方法",
    billingHeading: "付款与记录商户",
    billingNote: "answerprint.dev 由 Mosiken LLC 运营。网站直接购买的付款由我们的线上经销商及记录商户（Merchant of Record）Paddle.com 处理，并享有 30 天退款保证。",
    termsLink: "服务条款",
    refundsLink: "退款政策",
  },
  en: {
    label: "Pricing",
    title: "Choose a plan for your research volume",
    body: "Compare project counts and full audits per month. Start with Free or choose 30 days of paid access.",
    actions: { free: "Start a free audit", pro: "See how to enroll in Pro", scale: "See how to enroll in Scale" },
    sharedHeading: "Trace findings to original answers",
    shared: "Each project brings model responses, a term map, research opportunities, and their supporting samples together. Keep observation settings consistent to compare results over time.",
    methodology: "Read the methodology",
    billingHeading: "Billing & Merchant of Record",
    billingNote: "answerprint.dev is operated by Mosiken LLC. Direct website payments are processed by Paddle.com as Merchant of Record, with a 30-day money-back guarantee.",
    termsLink: "Terms of Service",
    refundsLink: "Refund Policy",
  },
} as const satisfies Record<Locale, object>;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = normalizeLocale((await params).locale);
  return { title: `${copy[locale].label} | CIP`, description: copy[locale].body };
}

export default async function PricingPage({ params }: PageProps) {
  const locale = normalizeLocale((await params).locale);
  const content = copy[locale];
  const planCopy = getPlanCopy(locale);

  return (
    <PublicPage locale={locale} page="pricing">
      <PublicIntro label={content.label} title={content.title} body={content.body} />

      <div className={styles.plans}>
        {PLAN_ORDER.map((planId) => {
          const plan = getPlan(planId);
          return (
            <section key={planId} id={planId} className={styles.plan} data-plan={planId} aria-labelledby={`plan-${planId}`}>
              <h2 id={`plan-${planId}`}>{planCopy[planId]}</h2>
              <p className="text-sm leading-6 text-muted-foreground min-[840px]:min-h-12">
                {planCopy.taglines[planId]}
              </p>
              <div className="mt-5 flex flex-wrap items-baseline gap-1">
                {plan.priceUsd === null ? (
                  <span className="text-3xl font-semibold">{planCopy.contact}</span>
                ) : (
                  <>
                    <span className="font-mono text-4xl font-semibold">${plan.priceUsd}</span>
                    {planId !== "free" ? <span className="text-sm text-muted-foreground">{planCopy.perMonth}</span> : null}
                  </>
                )}
              </div>
              <dl className="text-sm">
                {PUBLIC_PLAN_LIMITS.map((key) => (
                  <div key={key}>
                    <dt>{planCopy.limitLabels[key]}</dt>
                    <dd>{formatLimit(plan.limits[key], locale)}</dd>
                  </div>
                ))}
              </dl>
              <PublicAction href={getPlanStartHref(locale, planId)} quiet={planId !== "free"}>
                {content.actions[planId]}
              </PublicAction>
            </section>
          );
        })}
      </div>

      <section className={styles.note}>
        <div>
          <h2>{content.sharedHeading}</h2>
          <p className="mt-2 text-sm">{content.shared}</p>
        </div>
        <PublicAction href={`/${locale}/methodology`} quiet>{content.methodology}</PublicAction>
      </section>

      <section className={styles.note}>
        <div>
          <h2>{content.billingHeading}</h2>
          <p className="mt-2 text-sm">{content.billingNote}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href={`/${locale}/terms`} prefetch={false} className={styles.quietAction}>
            {content.termsLink}
          </Link>
          <Link href={`/${locale}/refunds`} prefetch={false} className={styles.quietAction}>
            {content.refundsLink}
          </Link>
        </div>
      </section>
    </PublicPage>
  );
}
