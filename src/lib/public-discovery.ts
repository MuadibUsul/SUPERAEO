import { DEFAULT_LOCALE, LOCALES, type Locale } from "@/i18n/config";

export const discoverablePublicPaths = [
  "",
  "/product",
  "/use-cases",
  "/methodology",
  "/pricing",
  "/benchmarks",
  "/case-studies",
  "/security",
  "/privacy",
  "/terms",
  "/refunds",
  "/changelog",
] as const;

export function getPublicOrigin(): URL | undefined {
  try {
    const configured = new URL(process.env.APP_BASE_URL || "https://answerprint.dev");
    if (
      !["http:", "https:"].includes(configured.protocol) ||
      configured.username ||
      configured.password ||
      configured.hostname === "your.domain.com"
    ) return undefined;
    return new URL(configured.origin);
  } catch {
    return undefined;
  }
}

export function localizePublicUrl(origin: URL, locale: Locale, path = "") {
  return new URL(`/${locale}${path}`, origin).href;
}

export function publicLanguageAlternates(origin: URL, path = "") {
  return {
    ...Object.fromEntries(LOCALES.map((locale) => [locale, localizePublicUrl(origin, locale, path)])),
    "x-default": localizePublicUrl(origin, DEFAULT_LOCALE, path),
  };
}
