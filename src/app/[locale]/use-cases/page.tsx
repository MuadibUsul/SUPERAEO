import { PublicAction, PublicIntro, PublicPage, PublicRows } from "@/components/marketing/public-page";
import styles from "@/components/marketing/public-page.module.css";
import { normalizeLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

type PageProps = {
  params: Promise<{ locale: string }>;
};

export default async function UseCasesPage({ params }: PageProps) {
  const { locale: rawLocale } = await params;
  const locale = normalizeLocale(rawLocale);
  const dictionary = getDictionary(locale);
  const copy = dictionary.marketingPages.useCases;

  return (
    <PublicPage locale={locale} page="use-cases">
      <div className={styles.spread}>
        <PublicIntro label={dictionary.nav.useCases} title={copy.title} body={copy.intro}>
          <div className={styles.actions}>
            <PublicAction locale={locale} path="start">{copy.cta}</PublicAction>
          </div>
        </PublicIntro>
        <PublicRows items={dictionary.useCases} />
      </div>
    </PublicPage>
  );
}
