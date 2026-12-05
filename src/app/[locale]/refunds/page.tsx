import type { Metadata } from "next";

import { TrustPage } from "@/components/marketing/trust-page";
import { normalizeLocale } from "@/i18n/config";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = normalizeLocale((await params).locale);
  return {
    title: locale === "zh-CN" ? "退款政策 | Answerprint" : "Refund Policy | Answerprint",
    description:
      locale === "zh-CN"
        ? "Answerprint（answerprint.dev）退款政策：通过 Paddle 直接购买享 30 天退款保证。"
        : "Refund Policy for Answerprint (answerprint.dev): 30-day money-back guarantee for direct purchases via Paddle.",
  };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  return <TrustPage locale={normalizeLocale((await params).locale)} kind="refunds" />;
}
