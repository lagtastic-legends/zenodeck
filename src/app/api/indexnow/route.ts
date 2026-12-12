import { NextResponse } from "next/server";
import { INDEXNOW_KEY, SITE_URL, canonicalUrl } from "@/config/site";
import {
  ALL_OPENJELLYKIT_CATEGORIES,
  getAllIndexableToolSlugs,
} from "@/lib/seo/tool-seo-content";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const adminSecret = process.env.INDEXNOW_ADMIN_SECRET;
  const authHeader = req.headers.get("authorization") || "";
  if (!adminSecret || authHeader !== `Bearer ${adminSecret}`) {
    return NextResponse.json(
      { error: "Unauthorized: INDEXNOW_ADMIN_SECRET bearer token required." },
      { status: 401 },
    );
  }

  let bodyUrls: string[] | undefined;
  try {
    const json = (await req.json()) as { urlList?: unknown };
    if (Array.isArray(json?.urlList)) {
      bodyUrls = json.urlList
        .filter((u): u is string => typeof u === "string" && u.startsWith(SITE_URL))
        .slice(0, 10000);
    }
  } catch {
    // default to full sitemap list when empty body posted
  }

  const urls =
    bodyUrls && bodyUrls.length > 0
      ? bodyUrls
      : [
          canonicalUrl("/"),
          canonicalUrl("/tools/"),
          ...ALL_OPENJELLYKIT_CATEGORIES.map((c) => canonicalUrl(`/category/${c}/`)),
          ...getAllIndexableToolSlugs().map((s) => canonicalUrl(`/tools/${s}/`)),
        ];

  const host = new URL(SITE_URL).host;
  const payload = {
    host,
    key: INDEXNOW_KEY,
    keyLocation: `${SITE_URL}/${INDEXNOW_KEY}.txt`,
    urlList: urls,
  };

  const upstream = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });

  return NextResponse.json(
    {
      submitted: urls.length,
      indexNowStatus: upstream.status,
      ok: upstream.ok,
    },
    { status: upstream.ok ? 200 : 502 },
  );
}
