"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Locale } from "@/i18n/config";
import { CipMark } from "@/components/brand/cip-mark";
import { OdometerText, TicketButton } from "@/components/marketing/motion-primitives";
import "./site.css";

export function SiteFooter({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  const section = pathname.split("/")[2];
  if (section === "app" || section === "admin") return null;
  const zh = locale === "zh-CN";
  const resources = [
    ["methodology", zh ? "方法论" : "Methodology"],
    ["benchmarks", zh ? "基准测试" : "Benchmarks"],
    ["case-studies", zh ? "案例" : "Case studies"],
    ["changelog", zh ? "更新记录" : "Changelog"],
  ];
  const policies = [
    ["terms", zh ? "服务条款" : "Terms"],
    ["privacy", zh ? "隐私" : "Privacy"],
    ["refunds", zh ? "退款政策" : "Refunds"],
    ["security", zh ? "安全" : "Security"],
  ];
  function footerLinks(links: string[][]) {
    return links.map(([path, label]) => (
      <Link key={path} href={`/${locale}/${path}`} prefetch={false}
        aria-current={pathname === `/${locale}/${path}` ? "page" : undefined}>
        <OdometerText text={label} />
      </Link>
    ));
  }
  return <footer className={section ? "site-footer" : "site-footer site-footer--home"}>
    <div className="site-footer-inner">
      <div className="site-footer-columns">
        <div className="site-footer-heading">
          <Link href={`/${locale}`} prefetch={false} className="site-footer-brand">
            <span className="site-reference-mark"><CipMark size={48} /></span>
            <span>{zh ? <>Answerprint<br />大模型答案可见性研究</> : <>Answerprint<br />AI Answer Visibility</>}</span>
          </Link>
          <p>{zh ? "研究品牌、产品或网站在 AI 答案中如何被提及、推荐和引用。" : "Study how AI answers mention, recommend, and cite brands, products, and websites."}</p>
          <div className="site-footer-actions">
            <TicketButton
              href={`/${locale}/case-studies`}
              left={zh ? "查看案例" : "Case studies"}
              variant="ghost"
              showSignal={false}
            />
            <TicketButton
              href={`/${locale}/start`}
              left={zh ? "开始" : "Start"}
              right={zh ? "认知审计" : "Audit"}
              variant="dark"
              showSignal
            />
          </div>
        </div>
        <nav aria-label={zh ? "研究资源" : "Research resources"}>
          <p>{zh ? "资源" : "Resources"}</p>
          {footerLinks(resources)}
        </nav>
        <nav aria-label={zh ? "政策" : "Policies"}>
          <p>{zh ? "政策" : "Policies"}</p>
          {footerLinks(policies)}
        </nav>
      </div>
      <div className="site-footer-footnote">
        <span>© Mosiken LLC · Answerprint · answerprint.dev</span>
        <span>
          <a href="mailto:contact@mosiken.org">contact@mosiken.org</a>
          {" · "}
          {zh ? "大模型答案可见性研究" : "AI answer visibility research"}
        </span>
      </div>
    </div>
  </footer>;
}
