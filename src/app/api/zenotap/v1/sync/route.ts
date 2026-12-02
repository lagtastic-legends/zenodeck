import { NextRequest } from "next/server";
import { zenoTapDb } from "@/lib/zenotap/db";
import { zenoTapSecurity, zenoTapResponse, zenoTapCorsHeaders } from "@/lib/zenotap/security";

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: zenoTapCorsHeaders });
}

export async function GET(req: NextRequest) {
  // 1. Authenticate keyboard device via scoped syncToken
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return zenoTapResponse({ error: "Missing or invalid device Sync Token" }, { status: 401 });
  }

  const syncToken = authHeader.substring(7).trim();
  const link = zenoTapDb.getDeviceLinkBySyncToken(syncToken);

  if (!link) {
    return zenoTapResponse({ error: "Unauthorized or expired device token" }, { status: 401 });
  }

  // 2. Rate limit sync requests (max 60 sync polls per minute per device)
  const rateLimit = zenoTapSecurity.checkRateLimit(`sync:${link.id}`, 60, 60_000);
  if (!rateLimit.allowed) {
    return zenoTapResponse(
      { error: "Too many sync requests. Please back off." },
      { status: 429, headers: { "Retry-After": "10" } }
    );
  }

  // 3. Fetch user's deck items
  const items = zenoTapDb.getUserDeck(link.userId);

  // Return absolute URLs suitable for Android download from verified base origin
  const envBase = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "");
  let baseUrl = envBase || "https://omni-tool-two.vercel.app";
  if (!envBase) {
    try {
      const reqUrl = new URL(req.url);
      const hostname = reqUrl.hostname.toLowerCase();
      const isLoopback = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
      if (isLoopback || hostname === "omni-tool-two.vercel.app") {
        baseUrl = reqUrl.origin;
      }
    } catch {
      // fall back to default verified origin
    }
  }

  const payload = items.map((item) => ({
    id: item.id,
    filename: item.filename,
    originalName: item.originalName,
    downloadUrl: item.url.startsWith("http") ? item.url : `${baseUrl}${item.url}`,
    size: item.size,
    width: item.width,
    height: item.height,
    updatedAt: item.updatedAt,
  }));

  return zenoTapResponse({
    success: true,
    deviceId: link.id,
    deviceName: link.deviceName,
    count: payload.length,
    deck: payload,
    syncedAt: Date.now(),
  });
}
