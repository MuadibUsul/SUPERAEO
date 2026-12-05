import type { Metadata } from "next";
import Link from "next/link";

import { PublicAction, PublicIntro, PublicPage } from "@/components/marketing/public-page";
import styles from "@/components/marketing/public-page.module.css";
import { PublicNebulaHero } from "@/components/marketing/public-nebula-hero";
import { normalizeLocale } from "@/i18n/config";
import { getResearchCopy } from "@/i18n/research";

type PageProps = { params: Promise<{ locale: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const zh = normalizeLocale((await params).locale) === "zh-CN";
  return {
    title: zh ? "研究样本 · CIP" : "Study sample · CIP",
    robots: { index: false, follow: true },
  };
}

export default async function StudySamplePage({ params }: PageProps) {
  const locale = normalizeLocale((await params).locale);
  const zh = locale === "zh-CN";
  const copy = getResearchCopy(locale);
  return (
    <PublicPage locale={locale} page="benchmarks/sample">
      <div className={styles.spread}>
        <PublicIntro
          title={zh ? "研究样本" : "Study sample"}
          body={zh
            ? "词图把模型回答里的术语按语义分类。图中会标明它来自已公开的研究，还是用于解释图例的演示数据。"
            : "The term map groups terms from model answers. Its label indicates whether it comes from a published study or from illustrative data."}
        >
          <div className={styles.actions}>
            <PublicAction locale={locale} path="start">{copy.start}</PublicAction>
            <Link href={`/${locale}/methodology`} prefetch={false} className={styles.quietAction}>
              {copy.methodology}
            </Link>
          </div>
        </PublicIntro>
        <PublicNebulaHero locale={locale} copy={copy.figure} mode="published" />
      </div>
    </PublicPage>
  );
}
