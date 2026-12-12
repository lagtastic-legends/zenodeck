import type { MetadataRoute } from "next";
import { SITE_URL } from "@/config/site";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/tools/", "/category/", "/privacy/", "/terms/", "/_next/static/"],
        disallow: ["/api/", "/thank-you/"],
      },
      {
        userAgent: "Googlebot",
        allow: ["/", "/tools/", "/category/", "/privacy/", "/terms/"],
        disallow: ["/api/", "/thank-you/"],
      },
      {
        userAgent: "Bingbot",
        allow: ["/", "/tools/", "/category/", "/privacy/", "/terms/"],
        disallow: ["/api/", "/thank-you/"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
