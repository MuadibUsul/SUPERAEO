import Link from "next/link";

import { CipMark } from "@/components/brand/cip-mark";
import { OdometerText } from "@/components/marketing/motion-primitives";
import type { Locale } from "@/i18n/config";
import { SiteMenu } from "./site-menu";
import { SiteMinimap } from "./site-minimap";
import "./site.css";

type PublicPage = "product" | "use-cases" | "pricing" | "methodology" | "security" |
  "privacy" | "terms" | "refunds" | "changelog" | "benchmarks" | "benchmarks/sample" | "case-studies" | "start" | "login" | "signup";

function DockBrand({ locale }: { locale: Locale }) {
  return (
    <Link href={`/${locale}`} prefetch={false} className="site-dock-brand" aria-label={locale === "zh-CN" ? "Answerprint 首页" : "Answerprint home"}>
      <span className="site-reference-mark"><CipMark size={30} /></span>
    </Link>
  );
}

export function SiteHeader({ locale, page, showPrimaryCta = true, alternateHref }: {
  locale: Locale;
  page?: PublicPage;
  showPrimaryCta?: boolean;
  alternateHref?: string;
}) {
  const zh = locale === "zh-CN";
  const home = !page;
  const alternate = zh ? "en" : "zh-CN";
  const links = [
    { path: "product", anchor: "research-features", label: zh ? "研究能力" : "Features" },
    { path: "use-cases", anchor: "research-workbench", label: zh ? "工作台" : "The Lab" },
    { path: "case-studies", anchor: "research-evidence", label: zh ? "样本展示" : "Showcase" },
    { path: "pricing", anchor: "research-pricing", label: zh ? "定价" : "Pricing" },
    { path: "benchmarks", anchor: "research-faq", label: zh ? "问答" : "FAQ" },
    { path: "methodology", label: zh ? "方法" : "Docs", accessibleLabel: zh ? "方法与信任" : "Methodology" },
  ];
  const ticker = zh
    ? "ANSWERPRINT.DEV  ·  大模型答案可见性研究  ·  多模型采样  ·  语义词图  ·  可追溯原始回答与签名报告  ·  "
    : "ANSWERPRINT.DEV  ·  AI ANSWER VISIBILITY RESEARCH  ·  MULTI-MODEL SAMPLING  ·  TERM MAP  ·  VERIFIABLE EVIDENCE  ·  ";

  const primaryLinks = links.map(({ path, anchor, label, accessibleLabel }) => (
    <li key={path}>
      <Link
        href={home && anchor ? `#${anchor}` : `/${locale}/${path}`}
        prefetch={false}
        aria-current={page === path ? "page" : undefined}
        aria-label={accessibleLabel}
        className={path === "pricing" ? "site-dock-signal" : undefined}
      >
        <OdometerText text={label} />
      </Link>
    </li>
  ));

  function tickerRow() {
    return (
      <div className="site-dock-ticker">
        <div className="site-dock-track" aria-hidden="true">
          <div className="site-dock-marquee">
            <span>{ticker}</span>
            <span>{ticker}</span>
          </div>
        </div>
        <div className="site-dock-tools">
          <Link href={alternateHref ?? `/${alternate}${page ? `/${page}` : ""}`} prefetch={false}
            hrefLang={alternate} lang={alternate} aria-label={zh ? "English" : "中文"}>{zh ? "EN" : "中文"}</Link>
          <Link href={`/${locale}/login`} prefetch={false}
            aria-current={page === "login" ? "page" : undefined}>{zh ? "登录" : "Login"}</Link>
        </div>
      </div>
    );
  }

  return (
    <header className="site-header">
      <div className="site-dock-frame">
        <div className="site-dock-inner site-dock-desktop">
          <nav aria-label={zh ? "主导航" : "Primary navigation"}>
            <ul className="site-dock-nav"><li><DockBrand locale={locale} /></li>{primaryLinks}</ul>
          </nav>
          {tickerRow()}
        </div>
        <div className="site-dock-inner site-dock-mobile">
          <DockBrand locale={locale} />
          <SiteMenu
            label={zh ? "打开菜单" : "Open menu"}
            closeLabel={zh ? "关闭菜单" : "Close menu"}
            text={zh ? "菜单" : "Menu"}
          >
            <nav aria-label={zh ? "主导航" : "Primary navigation"}>
              <ul>{primaryLinks}</ul>
            </nav>
            {showPrimaryCta && !home && <Link className="site-dock-mobile-cta" href={`/${locale}/start`} prefetch={false}>
              {zh ? "开始研究" : "Start research"}
            </Link>}
          </SiteMenu>
          {tickerRow()}
        </div>
      </div>
      {home && <SiteMinimap />}
    </header>
  );
}
