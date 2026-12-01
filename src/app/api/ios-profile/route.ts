import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { NextResponse } from "next/server";
import {
  buildIosWebClipProfileXml,
  extractEmbeddedIconBase64FromMobileconfig,
  IOS_PROFILE_MIME_TYPE,
  parseBooleanParam,
  sanitizeProfileFilename,
  sanitizeProfileLabel,
  validateIosProfileUrl,
} from "@/lib/ios/mobileconfig";

export const dynamic = "force-dynamic";

let cachedIconBase64: string | null | undefined;

function getBundledIosIconBase64(): string | null {
  if (cachedIconBase64 !== undefined) return cachedIconBase64;

  try {
    const mobileconfigPath = join(process.cwd(), "public", "zenodeck.mobileconfig");
    if (existsSync(mobileconfigPath)) {
      const extracted = extractEmbeddedIconBase64FromMobileconfig(
        readFileSync(mobileconfigPath, "utf8"),
      );
      if (extracted) {
        cachedIconBase64 = extracted;
        return cachedIconBase64;
      }
    }

    const pngPath = join(process.cwd(), "public", "icons", "icon-192.png");
    if (existsSync(pngPath)) {
      cachedIconBase64 = readFileSync(pngPath).toString("base64");
      return cachedIconBase64;
    }
  } catch {
    // Fall back to iconless WebClip profile if bundled assets cannot be read
  }

  cachedIconBase64 = null;
  return null;
}

export async function GET(request: Request) {
  const reqUrl = new URL(request.url);
  const params = reqUrl.searchParams;

  const label = sanitizeProfileLabel(params.get("label"));
  const rawUrl = params.get("url");
  const tool = params.get("tool");
  const fullscreen = parseBooleanParam(params.get("fullscreen"), true);
  const ignoreScope = parseBooleanParam(params.get("ignoreScope"), true);
  const removable = parseBooleanParam(params.get("removable"), true);

  const validation = validateIosProfileUrl(rawUrl, reqUrl.origin, tool);
  if (!validation.ok || !validation.url) {
    return NextResponse.json(
      { error: validation.error ?? "Invalid iOS Web Clip launch URL." },
      {
        status: 400,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const xml = buildIosWebClipProfileXml({
    label,
    url: validation.url,
    fullscreen,
    ignoreScope,
    removable,
    iconBase64: getBundledIosIconBase64(),
  });

  const filename = sanitizeProfileFilename(label);

  return new NextResponse(xml, {
    status: 200,
    headers: {
      "Content-Type": IOS_PROFILE_MIME_TYPE,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
