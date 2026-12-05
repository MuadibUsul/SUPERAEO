import { PublicAction, PublicIntro, PublicPage, PublicRows } from "@/components/marketing/public-page";
import styles from "@/components/marketing/public-page.module.css";
import { normalizeLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

type PageProps = {
  params: Promise<{ locale: string }>;
};

export default async function ProductPage({ params }: PageProps) {
  const { locale: rawLocale } = await params;
  const locale = normalizeLocale(rawLocale);
  const dictionary = getDictionary(locale);
  const copy = dictionary.marketingPages.product;

  return (
    <PublicPage locale={locale} page="product">
      <div className={styles.spread}>
        <PublicIntro label={dictionary.nav.product} title={copy.title} body={copy.body}>
          <div className={styles.actions}>
            <PublicAction locale={locale} path="start">{dictionary.nav.start}</PublicAction>
          </div>
        </PublicIntro>
        <PublicRows items={copy.cards} />
      </div>
    </PublicPage>
  );
}
