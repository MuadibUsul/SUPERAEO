import type { Metadata } from "next";

import { TrustPage } from "@/components/marketing/trust-page";
import { normalizeLocale } from "@/i18n/config";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = normalizeLocale((await params).locale);
  return {
    title: locale === "zh-CN" ? "服务条款 | Answerprint" : "Terms of Service | Answerprint",
    description:
      locale === "zh-CN"
        ? "Answerprint（answerprint.dev）服务条款，由 Mosiken LLC 运营，在线订单由 Paddle.com 作为记录商户处理。"
        : "Terms of Service for Answerprint (answerprint.dev), operated by Mosiken LLC with Paddle.com as Merchant of Record.",
  };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  return <TrustPage locale={normalizeLocale((await params).locale)} kind="terms" />;
}
