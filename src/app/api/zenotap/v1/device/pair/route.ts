import { NextRequest } from "next/server";
import crypto from "node:crypto";
import { zenoTapSecurity, zenoTapResponse, zenoTapCorsHeaders } from "@/lib/zenotap/security";
import { zenoTapDb } from "@/lib/zenotap/db";

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: zenoTapCorsHeaders });
}

// GET: Poll pairing code status (Called by desktop session)
export async function GET(req: NextRequest) {
  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";
  const pollLimit = zenoTapSecurity.checkRateLimit(`pair-poll:${clientIp}`, 30, 60_000);
  if (!pollLimit.allowed) {
    return zenoTapResponse(
      { error: "Too many pairing status checks. Please back off." },
      { status: 429, headers: { "Retry-After": "15" } },
    );
  }

  const linkId = req.nextUrl.searchParams.get("linkId") || "";
  const pairCode = req.nextUrl.searchParams.get("pairCode") || "";
  const query = linkId || pairCode;

  if (!query || query.length > 64) {
    return zenoTapResponse({ error: "Missing or invalid linkId or pairCode" }, { status: 400 });
  }

  const status = zenoTapDb.checkPairStatus(query);
  if (!status) {
    return zenoTapResponse({ success: true, confirmed: false, expired: true, notFound: true });
  }

  return zenoTapResponse({
    success: true,
    confirmed: status.confirmed,
    deviceName: status.deviceName || null,
    expired: status.expired,
  });
}

// POST: Generate a new 6-digit pair code (Called from ZenoDeck Web / App)
export async function POST(req: NextRequest) {
  if (!zenoTapSecurity.isAllowedOrigin(req)) {
    return zenoTapResponse({ error: "Untrusted origin" }, { status: 403 });
  }

  const user = zenoTapSecurity.extractUser(req);
  if (!user) {
    return zenoTapResponse({ error: "Authentication required" }, { status: 401 });
  }

  // Cryptographically random 6-digit pairing code (100000 - 999999)
  const pairCode = crypto.randomInt(100000, 1000000).toString();
  const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes

  const linkId = zenoTapDb.createPairCode(user.userId, pairCode, expiresAt);

  return zenoTapResponse({
    success: true,
    linkId,
    pairCode,
    expiresAt,
    expiresInSeconds: 600,
  });
}

// PUT: Confirm pairing from Android ZenoTap App
export async function PUT(req: NextRequest) {
  let body: { pairCode?: string; deviceName?: string };
  try {
    body = await req.json();
  } catch {
    return zenoTapResponse({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { pairCode, deviceName } = body;
  if (!pairCode || pairCode.length !== 6) {
    return zenoTapResponse({ error: "Invalid or missing 6-digit pair code" }, { status: 400 });
  }

  // Rate limit pairing attempts to prevent brute force (max 5 attempts/minute)
  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0] || "127.0.0.1";
  const rateLimit = zenoTapSecurity.checkRateLimit(`pair:${clientIp}`, 5, 60_000);
  if (!rateLimit.allowed) {
    return zenoTapResponse(
      { error: "Too many pairing attempts. Please wait 1 minute." },
      { status: 429 }
    );
  }

  // Generate permanent, cryptographically strong sync token for the keyboard
  const syncToken = `zt_sync_${crypto.randomBytes(24).toString("hex")}`;
  const result = zenoTapDb.confirmPairCode(pairCode, deviceName || "Android Device", syncToken);

  if (!result) {
    return zenoTapResponse(
      { error: "Pairing code is invalid or has expired." },
      { status: 404 }
    );
  }

  return zenoTapResponse({
    success: true,
    syncToken,
    deviceName: deviceName || "Android Device",
    message: "Device successfully paired to ZenoTap cloud deck!",
  });
}
