import type { Metadata } from "next";

import { SiteHeader } from "@/components/layout/site-header";
import { TicketButton } from "@/components/marketing/motion-primitives";
import { PublicNebulaHero } from "@/components/marketing/public-nebula-hero";
import { ReferenceGuideFab } from "@/components/marketing/reference-guide-fab";
import { ReferenceReel } from "@/components/marketing/reference-reel";
import { ReferenceResearchSections } from "@/components/marketing/reference-research-sections";
import { ReferenceVortex } from "@/components/marketing/reference-vortex";
import { normalizeLocale } from "@/i18n/config";
import { getResearchCopy } from "@/i18n/research";
import { getPublicOrigin, localizePublicUrl, publicLanguageAlternates } from "@/lib/public-discovery";
import "./research.css";

type PageProps = { params: Promise<{ locale: string }> };

// Fail the build if a future change adds request-specific data to the public landing page.
export const dynamic = "error";

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = normalizeLocale((await params).locale);
  const copy = getResearchCopy(locale);
  const origin = getPublicOrigin();
  const url = origin ? localizePublicUrl(origin, locale) : undefined;
  return {
    title: copy.pageTitle,
    description: copy.description,
    alternates: origin ? { canonical: url, languages: publicLanguageAlternates(origin) } : undefined,
    openGraph: {
      title: copy.pageTitle,
      description: copy.description,
      url,
      type: "website",
      siteName: "Answerprint",
      locale: locale === "en" ? "en_US" : "zh_CN",
      alternateLocale: locale === "en" ? "zh_CN" : "en_US",
    },
  };
}

export default async function HomePage({ params }: PageProps) {
  const locale = normalizeLocale((await params).locale);
  const copy = getResearchCopy(locale);
  const zh = locale === "zh-CN";
  const origin = getPublicOrigin();
  const application = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Answerprint",
    description: copy.description,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    inLanguage: locale,
    ...(origin && { url: localizePublicUrl(origin, locale) }),
  };

  return (
    <div className="research-home">
      <link rel="preload" href="/fonts/geist-sans-91c5a51d.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      <link rel="preload" href="/fonts/geist-mono-6ff72ec3.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      <a href="#main-content" className="skip-link">{copy.skip}</a>
      <SiteHeader locale={locale} />
      <main id="main-content" tabIndex={-1}>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(application).replace(/</g, "\\u003c") }} />
        <section className="reference-dive" aria-labelledby="research-title">
          <div className="reference-stage">
            <div className="reference-dive-copy">
              <div className="reference-intro">
                <p className="reference-kicker">{copy.kicker}</p>
                <h1 id="research-title">
                  <span>{copy.headline[0]}</span>{" "}<span>{copy.headline[1]}</span>
                </h1>
                <p className="reference-description">{copy.description}</p>
                <div className="reference-actions">
                  <TicketButton
                    href={`/${locale}/start`}
                    left={zh ? "免费" : "Free"}
                    right={zh ? "开始审计" : "Audit"}
                    variant="dark"
                    showSignal
                    ariaLabel={copy.start}
                  />
                  <ReferenceReel locale={locale} />
                </div>
              </div>
              <a href="#how-it-works" className="reference-scroll">
                <span className="reference-scroll-cue" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                {copy.scroll}
              </a>
            </div>
            <div className="reference-vortex-pane">
              <ReferenceVortex locale={locale} />
            </div>
          </div>
        </section>
        <ReferenceResearchSections
          locale={locale}
          semanticFigure={<PublicNebulaHero copy={copy.figure} locale={locale} />}
        />
      </main>
      <ReferenceGuideFab locale={locale} />
    </div>
  );
}
