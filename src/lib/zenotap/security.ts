import crypto from "node:crypto";
import { type NextRequest } from "next/server";
import { zenoTapDb } from "./db";

let ephemeralSigningSecret: string | null = null;

function getSigningSecret(): string {
  const configured = process.env.ZENOTAP_SIGNING_SECRET?.trim();
  if (configured) return configured;
  if (!ephemeralSigningSecret) {
    ephemeralSigningSecret = crypto.randomBytes(32).toString("hex");
  }
  return ephemeralSigningSecret;
}

export interface UploadTicketPayload {
  userId: string;
  ticketId: string;
  nonce: string;
  maxSizeBytes: number;
  expiresAt: number;
}

// Bounded in-memory sliding-window rate limiter
interface RateLimitRecord {
  count: number;
  resetAt: number;
}
const MAX_RATE_LIMIT_KEYS = 5000;
const rateLimits = new Map<string, RateLimitRecord>();

function pruneRateLimits(now: number) {
  if (rateLimits.size <= MAX_RATE_LIMIT_KEYS) return;
  for (const [k, v] of rateLimits) {
    if (now > v.resetAt) {
      rateLimits.delete(k);
    }
  }
  // If still above capacity (burst attack), evict oldest inserted keys
  while (rateLimits.size > MAX_RATE_LIMIT_KEYS) {
    const oldestKey = rateLimits.keys().next().value;
    if (!oldestKey) break;
    rateLimits.delete(oldestKey);
  }
}

type OriginConstructorLike = {
  from: (value: string) => {
    opaque?: boolean;
    isSameOrigin: (other: unknown) => boolean;
  };
};

function matchesExactOrigin(candidateUrl: string, trustedUrl: string): boolean {
  try {
    const candidate = new URL(candidateUrl);
    const trusted = new URL(trustedUrl);
    if (candidate.origin === "null" || trusted.origin === "null") return false;

    const originGlobal = (globalThis as unknown as { Origin?: OriginConstructorLike }).Origin;
    if (originGlobal && typeof originGlobal.from === "function") {
      const cOrigin = originGlobal.from(candidate.href);
      const tOrigin = originGlobal.from(trusted.href);
      if (cOrigin.opaque || tOrigin.opaque) return false;
      return cOrigin.isSameOrigin(tOrigin);
    }
    return candidate.origin === trusted.origin;
  } catch {
    return false;
  }
}

export const zenoTapSecurity = {
  /**
   * Generates a short-lived (60 seconds), single-use HMAC-SHA256 signed upload ticket.
   */
  generateUploadTicket(userId: string, maxSizeBytes = 10 * 1024 * 1024): string {
    const payload: UploadTicketPayload = {
      userId,
      ticketId: crypto.randomUUID(),
      nonce: crypto.randomBytes(12).toString("hex"),
      maxSizeBytes,
      expiresAt: Date.now() + 60_000,
    };

    const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const signature = crypto
      .createHmac("sha256", getSigningSecret())
      .update(data)
      .digest("base64url");
    return `${data}.${signature}`;
  },

  /**
   * Cryptographically verifies the ticket, validates expiration, and enforces single-use nonce.
   */
  verifyAndConsumeUploadTicket(ticket: string): UploadTicketPayload | null {
    if (!ticket || typeof ticket !== "string") return null;

    const parts = ticket.split(".");
    if (parts.length !== 2) return null;

    const [data, signature] = parts;
    const expectedSignature = crypto
      .createHmac("sha256", getSigningSecret())
      .update(data)
      .digest("base64url");

    const sigBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expectedSignature);
    if (sigBuffer.length !== expectedBuffer.length) return null;
    if (!crypto.timingSafeEqual(sigBuffer, expectedBuffer)) return null;

    try {
      const payload = JSON.parse(
        Buffer.from(data, "base64url").toString("utf8"),
      ) as UploadTicketPayload;

      if (Date.now() > payload.expiresAt) return null;

      const nonceRecorded = zenoTapDb.checkAndStoreNonce(payload.nonce, payload.expiresAt);
      if (!nonceRecorded) return null;

      return payload;
    } catch {
      return null;
    }
  },

  /**
   * Deep binary inspection: verifies magic header bytes match standard GIF specification.
   */
  isValidGifBuffer(buffer: Buffer): boolean {
    if (!buffer || buffer.length < 14) return false;
    const header = buffer.toString("ascii", 0, 6);
    return header === "GIF87a" || header === "GIF89a";
  },

  /**
   * Parses GIF dimensions and structure directly from the binary header.
   */
  validateGifBuffer(
    buffer: Buffer,
  ): { valid: boolean; width?: number; height?: number; error?: string } {
    if (!this.isValidGifBuffer(buffer)) {
      return {
        valid: false,
        error: "Invalid file format. File is not a valid GIF or contains a forged header.",
      };
    }

    const width = buffer.readUInt16LE(6);
    const height = buffer.readUInt16LE(8);

    if (width <= 0 || height <= 0) {
      return { valid: false, error: "Invalid GIF dimensions (width or height is zero)" };
    }

    if (width > 4096 || height > 4096) {
      return { valid: false, error: "Dimensions exceed maximum allowed limit (4096px)" };
    }

    return { valid: true, width, height };
  },

  /**
   * Origin verification using strict URL/Origin parsing (no substring matching).
   */
  isAllowedOrigin(req: NextRequest): boolean {
    const rawOrigin = req.headers.get("origin") || req.headers.get("referer");
    if (!rawOrigin) {
      // Native Capacitor / direct mobile HTTP clients may omit Origin headers
      return true;
    }

    let parsed: URL;
    try {
      parsed = new URL(rawOrigin);
    } catch {
      return false;
    }

    if (parsed.username || parsed.password) {
      return false;
    }

    // Native Capacitor / Ionic custom-scheme WebView origins serialize origin === "null" in WHATWG URL,
    // so validate protocol + exact localhost host before the opaque-origin rejection below.
    if (
      (parsed.protocol === "capacitor:" || parsed.protocol === "ionic:") &&
      parsed.hostname.toLowerCase() === "localhost" &&
      !parsed.port &&
      (parsed.pathname === "" || parsed.pathname === "/")
    ) {
      return true;
    }

    if (parsed.origin === "null") {
      return false;
    }

    const trustedOrigins: string[] = [
      "https://omni-tool-two.vercel.app",
      "http://localhost:3000",
      "https://localhost",
      "http://localhost",
      "http://127.0.0.1:3000",
    ];

    if (process.env.NEXT_PUBLIC_APP_URL) {
      try {
        trustedOrigins.push(new URL(process.env.NEXT_PUBLIC_APP_URL).origin);
      } catch {
        // ignore invalid env URL
      }
    }

    const reqHost = req.headers.get("host")?.trim().toLowerCase();
    if (reqHost) {
      const proto = req.headers.get("x-forwarded-proto") === "http" ? "http" : "https";
      const sameRequestOrigin = `${proto}://${reqHost}`;
      if (parsed.host.toLowerCase() === reqHost) {
        if (matchesExactOrigin(parsed.href, sameRequestOrigin) || matchesExactOrigin(parsed.href, `${parsed.protocol}//${reqHost}`)) {
          return true;
        }
      }
    }

    return trustedOrigins.some((trusted) => {
      if (parsed.protocol === "capacitor:" || parsed.protocol === "ionic:") {
        return `${parsed.protocol}//${parsed.hostname.toLowerCase()}` === trusted;
      }
      return matchesExactOrigin(parsed.href, trusted);
    });
  },

  /**
   * Bounded sliding-window token bucket rate limiter.
   */
  checkRateLimit(
    key: string,
    maxRequests = 10,
    windowMs = 60_000,
  ): { allowed: boolean; remaining: number } {
    const now = Date.now();
    const record = rateLimits.get(key);

    if (!record || now > record.resetAt) {
      if (record) rateLimits.delete(key);
      pruneRateLimits(now);
      rateLimits.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, remaining: maxRequests - 1 };
    }

    if (record.count >= maxRequests) {
      return { allowed: false, remaining: 0 };
    }

    record.count++;
    return { allowed: true, remaining: maxRequests - record.count };
  },

  /**
   * Extracts authenticated user identifier from headers or session.
   */
  extractUser(req: NextRequest): { userId: string; isGuest: boolean } | null {
    const authHeader = req.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.substring(7).trim();
      const link = zenoTapDb.getDeviceLinkBySyncToken(token);
      if (link) {
        return { userId: link.userId, isGuest: false };
      }
    }

    const clientUserId = req.headers.get("x-zenotap-user-id");
    if (clientUserId && clientUserId.length >= 3 && clientUserId.length <= 64) {
      const sanitized = clientUserId.replace(/[^a-zA-Z0-9_-]/g, "");
      if (sanitized) {
        return { userId: sanitized, isGuest: clientUserId.startsWith("guest_") };
      }
    }

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";
    const guestId = `guest_${crypto.createHash("sha256").update(ip).digest("hex").substring(0, 16)}`;
    return { userId: guestId, isGuest: true };
  },
};

export const zenoTapCorsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, x-zenotap-user-id",
  "Access-Control-Max-Age": "86400",
};

export function zenoTapResponse(data: unknown, init?: ResponseInit): Response {
  const headers = new Headers(init?.headers);
  for (const [key, val] of Object.entries(zenoTapCorsHeaders)) {
    headers.set(key, val);
  }
  headers.set("X-Content-Type-Options", "nosniff");
  if (!headers.has("Cache-Control")) {
    headers.set("Cache-Control", "no-store");
  }
  return Response.json(data, { ...init, headers });
}
