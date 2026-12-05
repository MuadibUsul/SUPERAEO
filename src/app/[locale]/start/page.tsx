import { redirect } from "next/navigation";
import { z } from "zod";

import { PublicAction, PublicIntro, PublicPage } from "@/components/marketing/public-page";
import styles from "@/components/marketing/public-page.module.css";
import { normalizeLocale } from "@/i18n/config";
import { getCurrentSession, resolveSignedInDestination } from "@/server/auth/session";
import { checkoutAvailability } from "@/server/billing/checkout-service";
import { formatLimit, getPlan, getPlanCopy, getPlanStartHref, PUBLIC_PLAN_LIMITS } from "@/server/billing/plans";

type PageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ plan?: string | string[] }>;
};

const contactEmail = z.email();

export default async function StartPage({ params, searchParams }: PageProps) {
  const [{ locale: rawLocale }, { plan: requestedPlan }] = await Promise.all([params, searchParams]);
  const locale = normalizeLocale(rawLocale);
  const zh = locale === "zh-CN";
  const paidPlan = requestedPlan === "pro" || requestedPlan === "scale" ? requestedPlan : undefined;
  const session = await getCurrentSession();
  const payment = paidPlan ? checkoutAvailability() : null;
  const canCheckout = payment && (payment.providers.stripe || payment.providers.paypal);

  if (!paidPlan) {
    if (session) {
      redirect(await resolveSignedInDestination(
        {
          userId: session.user.id,
          role: session.role,
          organizationIds: session.user.memberships.map((membership) => membership.organizationId),
        },
        locale,
      ));
    }
  }

  const plan = getPlan(paidPlan ?? "free");
  const plans = getPlanCopy(locale);
  const name = plans[plan.id];
  const email = paidPlan ? contactEmail.safeParse(process.env.CIP_SALES_EMAIL?.trim()).data : undefined;
  const subject = encodeURIComponent(zh ? `咨询 CIP ${name}开通` : `CIP ${name} enrollment inquiry`);
  const heading = paidPlan
    ? (zh ? `${name}开通方式` : `How to enroll in ${name}`)
    : (zh ? "开始免费审计" : "Start a free audit");
  const summary = paidPlan
    ? canCheckout
      ? (zh ? "组织所有者可购买 30 天使用权益。付款确认后自动开通，到期可自行续购。" : "An organization owner can buy 30 days of access. Access starts after payment is confirmed, with the option to purchase another pass at expiry.")
      : (zh ? "已部署的工作台可继续使用。在线支付开启前，可联系运营负责人开通。" : "You can keep using your existing workspace. Ask the operator about access while checkout is unavailable.")
    : (zh ? "从一个品牌、人物、网站或产品开始。比较大模型的回答，并查看每条判断对应的采样证据。" : "Start with a brand, person, website, or product. Compare model responses and inspect the sampled evidence behind each finding.");
  const enrollLabel = paidPlan
    ? (zh ? "咨询开通" : "Ask about enrollment")
    : (zh ? "创建免费账号" : "Create a free account");

  return (
    <PublicPage
      locale={locale}
      page="start"
      showPrimaryCta={false}
      alternateHref={paidPlan ? getPlanStartHref(zh ? "en" : "zh-CN", paidPlan) : undefined}
    >
      <div className={styles.spread}>
        <PublicIntro title={heading} body={summary} />
        <section className={styles.entry}>
          <h2>{name}</h2>
          <p className="font-mono text-lg tabular-nums">
            {plan.priceUsd === null ? plans.contact : `$${plan.priceUsd}${plans.perMonth}`}
          </p>
          <dl className={styles.entryLimits}>
            {PUBLIC_PLAN_LIMITS.map((key) => (
              <div key={key}>
                <dt>{plans.limitLabels[key]}</dt>
                <dd>{formatLimit(plan.limits[key], locale)}</dd>
              </div>
            ))}
          </dl>
          {paidPlan && !email && !canCheckout ? (
            <p>{zh
              ? "此实例未配置商务邮箱。可联系部署负责人，或先用免费版建立一轮基线。"
              : "This instance has no sales inbox configured. Contact your deployment owner or build a first baseline on the Free plan."}</p>
          ) : null}
          <div className={styles.actions}>
            {paidPlan ? (
              <>
                {canCheckout ? (
                  session
                    ? <PublicAction href={`/${locale}/app/billing?plan=${paidPlan}`}>{zh ? "选择支付方式" : "Choose how to pay"}</PublicAction>
                    : <>
                        <PublicAction href={`/${locale}/login?plan=${paidPlan}`}>{zh ? "登录后选购" : "Log in to purchase"}</PublicAction>
                        <PublicAction href={`/${locale}/signup?plan=${paidPlan}`} quiet>{zh ? "创建组织账号" : "Create an organization account"}</PublicAction>
                      </>
                ) : email ? <PublicAction href={`mailto:${email}?subject=${subject}`}>{enrollLabel}</PublicAction> : null}
                <PublicAction locale={locale} path="start" quiet={Boolean(email)}>{zh ? "免费开始" : "Start free"}</PublicAction>
                <PublicAction href={`/${locale}/pricing#${paidPlan}`} quiet>{zh ? "比较套餐" : "Compare plans"}</PublicAction>
              </>
            ) : (
              <>
                <PublicAction locale={locale} path="signup">{enrollLabel}</PublicAction>
                <PublicAction locale={locale} path="login" quiet>{zh ? "已有账号，登录" : "Log in to your workspace"}</PublicAction>
              </>
            )}
          </div>
        </section>
      </div>
    </PublicPage>
  );
}
