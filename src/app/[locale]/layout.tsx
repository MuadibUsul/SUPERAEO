import { notFound } from "next/navigation";
import { SiteFooter } from "@/components/layout/site-footer";

import { isLocale, type Locale } from "@/i18n/config";

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  return <div lang={locale} className="flex min-h-dvh flex-col">{children}<SiteFooter locale={locale} /></div>;
}

export function generateStaticParams(): { locale: Locale }[] {
  return [{ locale: "zh-CN" }, { locale: "en" }];
}
