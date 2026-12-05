import { AuthForm } from "@/components/auth/auth-form";
import { SiteHeader } from "@/components/layout/site-header";
import { normalizeLocale } from "@/i18n/config";

type PageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ plan?: string | string[] }>;
};

export default async function SignupPage({ params, searchParams }: PageProps) {
  const [{ locale: rawLocale }, { plan }] = await Promise.all([params, searchParams]);
  const locale = normalizeLocale(rawLocale);

  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader locale={locale} page="signup" />
      <main className="flex flex-1 items-start justify-center px-4 pt-24 pb-12 sm:items-center sm:px-8 sm:pt-28 sm:pb-16">
        <AuthForm mode="signup" locale={locale} billingPlan={plan === "pro" || plan === "scale" ? plan : undefined} />
      </main>
    </div>
  );
}
