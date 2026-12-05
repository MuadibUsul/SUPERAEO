import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { SiteHeader } from "@/components/layout/site-header";
import type { Locale } from "@/i18n/config";
import styles from "./public-page.module.css";

type PublicPageProps = Omit<ComponentProps<typeof SiteHeader>, "page"> & {
  page: NonNullable<ComponentProps<typeof SiteHeader>["page"]>;
  children: ReactNode;
};

export function PublicPage({ locale, page, showPrimaryCta, alternateHref, children }: PublicPageProps) {
  return (
    <div className={styles.surface}>
      <a className="skip-link" href="#main-content">{locale === "zh-CN" ? "跳到正文" : "Skip to content"}</a>
      <SiteHeader locale={locale} page={page} showPrimaryCta={showPrimaryCta} alternateHref={alternateHref} />
      <main className={styles.main} id="main-content">
        {children}
      </main>
    </div>
  );
}

export function PublicIntro({ label, title, body, children }: {
  label?: string;
  title: string;
  body: string;
  children?: ReactNode;
}) {
  return (
    <header className={styles.intro}>
      {label ? <p className={styles.label}>{label}</p> : null}
      <h1>{title}</h1>
      <p className={styles.lede}>{body}</p>
      {children}
    </header>
  );
}

export function PublicRows({ items }: { items: readonly { title: string; body: string }[] }) {
  return (
    <div className={styles.rows}>
      {items.map(({ title, body }) => (
        <section key={title}>
          <h2>{title}</h2>
          <p>{body}</p>
        </section>
      ))}
    </div>
  );
}

type PublicActionProps = {
  quiet?: boolean;
  children: ReactNode;
} & (
  | { locale: Locale; path: "start" | "login" | "signup" | "product"; href?: never }
  | { href: string; locale?: never; path?: never }
);

export function PublicAction({ locale, path, href, quiet, children }: PublicActionProps) {
  const target = href ?? `/${locale}/${path}`;
  const className = quiet ? styles.quietAction : styles.action;
  const content = <>{children}<ArrowRight size={16} aria-hidden="true" /></>;

  if (target.startsWith("mailto:")) {
    return <a href={target} className={className}>{content}</a>;
  }

  return (
    <Link href={target} prefetch={false} className={className}>{content}</Link>
  );
}
