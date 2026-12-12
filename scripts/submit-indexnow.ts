import { INDEXNOW_KEY, SITE_URL, canonicalUrl } from "../src/config/site";
import {
  ALL_OPENJELLYKIT_CATEGORIES,
  getAllIndexableToolSlugs,
} from "../src/lib/seo/tool-seo-content";

async function submitIndexNow() {
  const host = new URL(SITE_URL).host;
  const urls = [
    canonicalUrl("/"),
    canonicalUrl("/tools/"),
    canonicalUrl("/privacy/"),
    canonicalUrl("/terms/"),
    ...ALL_OPENJELLYKIT_CATEGORIES.map((c) => canonicalUrl(`/category/${c}/`)),
    ...getAllIndexableToolSlugs().map((s) => canonicalUrl(`/tools/${s}/`)),
  ];

  console.log(`Submitting ${urls.length} canonical URLs for ${host} to IndexNow (Bing / DuckDuckGo / Yandex / Seznam / Brave)...`);

  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      host,
      key: INDEXNOW_KEY,
      keyLocation: `${SITE_URL}/${INDEXNOW_KEY}.txt`,
      urlList: urls,
    }),
    signal: AbortSignal.timeout(20_000),
  });

  const text = await res.text().catch(() => "");
  console.log(`IndexNow response: HTTP ${res.status} ${res.statusText}${text ? ` — ${text}` : ""}`);
  if (!res.ok) process.exit(1);
}

submitIndexNow().catch((err) => {
  console.error("IndexNow submission failed:", err);
  process.exit(1);
});
