import type { MetadataRoute } from "next";

import { LOCALES } from "@/i18n/config";
import { discoverablePublicPaths, getPublicOrigin, localizePublicUrl, publicLanguageAlternates } from "@/lib/public-discovery";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = getPublicOrigin();
  if (!origin) return [];
  return discoverablePublicPaths.flatMap((path) => LOCALES.map((locale) => ({
    url: localizePublicUrl(origin, locale, path),
    alternates: { languages: publicLanguageAlternates(origin, path) },
  })));
}
