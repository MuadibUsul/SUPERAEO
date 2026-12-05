import type { MetadataRoute } from "next";

import { LOCALES } from "@/i18n/config";
import { getPublicOrigin } from "@/lib/public-discovery";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const origin = getPublicOrigin();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/verify/",
        ...LOCALES.flatMap((locale) => [`/${locale}/app`, `/${locale}/admin`]),
      ],
    },
    ...(origin && { sitemap: new URL("/sitemap.xml", origin).href }),
  };
}
