/**
 * Pure-TypeScript Apple iOS/iPadOS Configuration Profile (.mobileconfig) generator,
 * origin validator, and Safari environment detector for ZenoDeck.
 */

export const DEFAULT_IOS_ORIGIN = "https://omni-tool-two.vercel.app";
export const IOS_PROFILE_IDENTIFIER = "com.zenodeck.app.profile";
export const IOS_WEBCLIP_IDENTIFIER = "com.zenodeck.app.webclip";
export const IOS_PROFILE_UUID = "82379D78-8623-49EE-9BD2-25BB92661A4D";
export const IOS_WEBCLIP_UUID = "E30FF67A-76DA-4E17-98B9-F7FD45310CA8";
export const IOS_PROFILE_MIME_TYPE = "application/x-apple-aspen-config; charset=utf-8";
export const MAX_WEBCLIP_LABEL_LENGTH = 32;

const TOOL_SLUG_REGEX = /^[a-z0-9-]{1,64}$/;

export interface IosWebClipOptions {
  label?: string;
  url: string;
  fullscreen?: boolean;
  ignoreScope?: boolean;
  removable?: boolean;
  iconBase64?: string | null;
}

export interface UrlValidationResult {
  ok: boolean;
  url?: string;
  origin?: string;
  error?: string;
}

export interface IosEnvironmentInfo {
  isIos: boolean;
  isIpadDesktopMode: boolean;
  isSafari: boolean;
  isChromeIos: boolean;
  isFirefoxIos: boolean;
  isEdgeIos: boolean;
  isInAppBrowser: boolean;
  isStandalone: boolean;
}

type OriginConstructorLike = {
  from: (value: string) => {
    opaque?: boolean;
    isSameOrigin: (other: unknown) => boolean;
  };
};

/**
 * Escapes XML special characters so untrusted strings cannot break plist structure.
 */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Validates same-origin equivalence using the platform Origin API when available
 * and falling back to strict URL tuple comparison (explicitly rejecting opaque "null" origins).
 */
export function isSameTrustedOrigin(candidateUrl: string, trustedOriginUrl: string): boolean {
  try {
    const candidateParsed = new URL(candidateUrl);
    const trustedParsed = new URL(trustedOriginUrl);

    if (candidateParsed.origin === "null" || trustedParsed.origin === "null") {
      return false;
    }

    const originGlobal = (globalThis as unknown as { Origin?: OriginConstructorLike }).Origin;
    if (originGlobal && typeof originGlobal.from === "function") {
      const candidateOrigin = originGlobal.from(candidateParsed.href);
      const trustedOrigin = originGlobal.from(trustedParsed.href);
      if (candidateOrigin.opaque || trustedOrigin.opaque) {
        return false;
      }
      return candidateOrigin.isSameOrigin(trustedOrigin);
    }

    return candidateParsed.origin === trustedParsed.origin;
  } catch {
    return false;
  }
}

function isLoopbackHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

function isPermittedDeploymentBase(originUrl: string): boolean {
  try {
    const parsed = new URL(originUrl);
    if (parsed.origin === "null") return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.protocol === "https:") return true;
    return parsed.protocol === "http:" && isLoopbackHost(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Resolves the trusted base origin for iOS Web Clip links from an optional runtime/request origin.
 */
export function resolveTrustedOrigin(requestOrigin?: string | null): string {
  if (requestOrigin && isPermittedDeploymentBase(requestOrigin)) {
    return new URL(requestOrigin).origin;
  }
  return DEFAULT_IOS_ORIGIN;
}

/**
 * Validates and normalizes an optional quick-launch tool slug.
 */
export function normalizeToolSlug(rawTool?: string | null): string | null {
  if (!rawTool) return null;
  const trimmed = rawTool.trim().toLowerCase();
  if (!trimmed || trimmed === "dashboard") return null;
  return TOOL_SLUG_REGEX.test(trimmed) ? trimmed : null;
}

/**
 * Strictly validates a custom Web Clip launch URL against trusted origins to prevent open redirects,
 * scheme downgrades, credential injection, and opaque origin payloads.
 */
export function validateIosProfileUrl(
  rawUrl?: string | null,
  requestOrigin?: string | null,
  toolSlug?: string | null,
): UrlValidationResult {
  const runtimeOrigin = resolveTrustedOrigin(requestOrigin);
  const trimmed = rawUrl?.trim() ?? "";

  let resolved: URL;
  try {
    if (!trimmed) {
      resolved = new URL(runtimeOrigin);
    } else if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
      resolved = new URL(trimmed, runtimeOrigin);
    } else {
      resolved = new URL(trimmed);
    }
  } catch {
    return { ok: false, error: "Invalid launch URL format." };
  }

  if (resolved.origin === "null") {
    return { ok: false, error: "Opaque origins are not permitted in iOS Web Clips." };
  }

  if (resolved.username || resolved.password) {
    return { ok: false, error: "Embedded URL credentials are not permitted." };
  }

  if (resolved.protocol !== "https:" && !(resolved.protocol === "http:" && isLoopbackHost(resolved.hostname))) {
    return { ok: false, error: "Launch URL must use HTTPS (or loopback HTTP in local development)." };
  }

  const matchesDefault = isSameTrustedOrigin(resolved.href, DEFAULT_IOS_ORIGIN);
  const matchesRuntime = Boolean(
    requestOrigin &&
      isPermittedDeploymentBase(requestOrigin) &&
      isSameTrustedOrigin(resolved.href, runtimeOrigin),
  );

  if (!matchesDefault && !matchesRuntime) {
    return {
      ok: false,
      error: "Launch URL must match the ZenoDeck deployment origin.",
    };
  }

  const cleanTool = normalizeToolSlug(toolSlug);
  if (cleanTool) {
    resolved.searchParams.set("tool", cleanTool);
  }

  return {
    ok: true,
    url: resolved.toString(),
    origin: resolved.origin,
  };
}

/**
 * Sanitizes the iPhone Home Screen Web Clip label.
 */
export function sanitizeProfileLabel(rawLabel?: string | null): string {
  if (!rawLabel) return "ZenoDeck";
  const cleaned = rawLabel
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_WEBCLIP_LABEL_LENGTH);
  return cleaned || "ZenoDeck";
}

/**
 * Produces a safe Content-Disposition ASCII filename ending in `.mobileconfig`.
 */
export function sanitizeProfileFilename(label: string): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${slug || "zenodeck"}.mobileconfig`;
}

/**
 * Parses common boolean query parameter representations safely.
 */
export function parseBooleanParam(raw: string | null | undefined, defaultValue: boolean): boolean {
  if (raw == null || raw === "") return defaultValue;
  const normalized = raw.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return defaultValue;
}

function deterministicUuid(seed: string): string {
  const states = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35];
  for (let i = 0; i < seed.length; i++) {
    const code = seed.charCodeAt(i);
    for (let s = 0; s < states.length; s++) {
      states[s] = Math.imul(states[s] ^ (code + s * 31), 0x01000193 + s * 2) >>> 0;
    }
  }
  const bytes = new Uint8Array(16);
  for (let s = 0; s < 4; s++) {
    const val = states[s];
    bytes[s * 4] = (val >>> 24) & 0xff;
    bytes[s * 4 + 1] = (val >>> 16) & 0xff;
    bytes[s * 4 + 2] = (val >>> 8) & 0xff;
    bytes[s * 4 + 3] = val & 0xff;
  }
  // Set RFC-4122 version 4 and variant bits cleanly
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0").toUpperCase()).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function normalizeBase64Icon(iconBase64?: string | null): string | null {
  if (!iconBase64) return null;
  const stripped = iconBase64.replace(/\s+/g, "");
  if (!stripped || !/^[A-Za-z0-9+/=]+$/.test(stripped)) return null;
  const wrapped = stripped.match(/.{1,68}/g)?.join("\n") ?? stripped;
  return wrapped;
}

/**
 * Extracts and normalizes the Base64 PNG `<data>` block from an existing `.mobileconfig` XML document.
 */
export function extractEmbeddedIconBase64FromMobileconfig(xml: string): string | null {
  const match = xml.match(/<key>Icon<\/key>\s*<data>([\s\S]*?)<\/data>/i);
  if (!match) return null;
  return normalizeBase64Icon(match[1]);
}

/**
 * Generates an Apple `.mobileconfig` XML Property List containing a Web Clip payload.
 */
export function buildIosWebClipProfileXml(options: IosWebClipOptions): string {
  const label = sanitizeProfileLabel(options.label);
  const fullscreen = options.fullscreen ?? true;
  const ignoreScope = options.ignoreScope ?? true;
  const removable = options.removable ?? true;
  const cleanUrl = options.url.trim();
  const normalizedIcon = normalizeBase64Icon(options.iconBase64);

  const isCanonicalDefault =
    label === "ZenoDeck" && cleanUrl.replace(/\/+$/, "") === DEFAULT_IOS_ORIGIN;

  const seed = `${label}|${cleanUrl}`;
  const suffix = isCanonicalDefault
    ? ""
    : `.${label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "custom"}`;

  const profileIdentifier = `${IOS_PROFILE_IDENTIFIER}${suffix}`;
  const webClipIdentifier = `${IOS_WEBCLIP_IDENTIFIER}${suffix}`;
  const profileUuid = isCanonicalDefault ? IOS_PROFILE_UUID : deterministicUuid(`profile:${seed}`);
  const webClipUuid = isCanonicalDefault ? IOS_WEBCLIP_UUID : deterministicUuid(`webclip:${seed}`);

  const escapedLabel = escapeXml(label);
  const escapedUrl = escapeXml(cleanUrl);
  const profileDisplayName =
    label === "ZenoDeck" ? "ZenoDeck for iOS" : `${escapedLabel} (ZenoDeck Web Clip)`;

  const iconBlock = normalizedIcon
    ? `      <key>Icon</key>
      <data>
${normalizedIcon}
      </data>`
    : "";

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>FullScreen</key>
      ${fullscreen ? "<true/>" : "<false/>"}
${iconBlock ? `${iconBlock}\n` : ""}      <key>IgnoreManifestScope</key>
      ${ignoreScope ? "<true/>" : "<false/>"}
      <key>IsRemovable</key>
      ${removable ? "<true/>" : "<false/>"}
      <key>Label</key>
      <string>${escapedLabel}</string>
      <key>PayloadDescription</key>
      <string>Adds ${escapedLabel} to the Home Screen as a ZenoDeck Web Clip</string>
      <key>PayloadDisplayName</key>
      <string>${escapedLabel}</string>
      <key>PayloadIdentifier</key>
      <string>${escapeXml(webClipIdentifier)}</string>
      <key>PayloadOrganization</key>
      <string>ZenoDeck</string>
      <key>PayloadType</key>
      <string>com.apple.webClip.managed</string>
      <key>PayloadUUID</key>
      <string>${webClipUuid}</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
      <key>Precomposed</key>
      <true/>
      <key>URL</key>
      <string>${escapedUrl}</string>
    </dict>
  </array>
  <key>PayloadDescription</key>
  <string>Installs ZenoDeck on your iPhone or iPad Home Screen as a standalone Web Clip app.</string>
  <key>PayloadDisplayName</key>
  <string>${profileDisplayName}</string>
  <key>PayloadIdentifier</key>
  <string>${escapeXml(profileIdentifier)}</string>
  <key>PayloadOrganization</key>
  <string>ZenoDeck</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>${profileUuid}</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>
`;
}

/**
 * Builds the `/api/ios-profile` path with sanitized query options.
 */
export function buildIosProfileApiPath(options: {
  label?: string;
  tool?: string | null;
  fullscreen?: boolean;
  ignoreScope?: boolean;
  removable?: boolean;
  baseOrigin?: string;
}): string {
  const params = new URLSearchParams();
  const label = sanitizeProfileLabel(options.label);
  const cleanTool = normalizeToolSlug(options.tool);

  if (label !== "ZenoDeck") params.set("label", label);
  if (cleanTool) params.set("tool", cleanTool);
  if (options.fullscreen === false) params.set("fullscreen", "false");
  if (options.ignoreScope === false) params.set("ignoreScope", "false");
  if (options.removable === false) params.set("removable", "false");

  const qs = params.toString();
  const path = qs ? `/api/ios-profile?${qs}` : "/api/ios-profile";
  if (options.baseOrigin && isPermittedDeploymentBase(options.baseOrigin)) {
    return `${new URL(options.baseOrigin).origin}${path}`;
  }
  return path;
}

/**
 * Detects iOS/iPadOS and distinguishes Apple Safari from third-party/in-app iOS WebViews
 * that cannot trigger `.mobileconfig` profile downloads cleanly.
 */
export function detectIosEnvironment(
  userAgent = "",
  maxTouchPoints = 0,
  standalone = false,
): IosEnvironmentInfo {
  const ua = userAgent || "";
  const isClassicIos = /iPhone|iPad|iPod/i.test(ua);
  const isIpadDesktopMode = /Macintosh/i.test(ua) && maxTouchPoints > 1;
  const isIos = isClassicIos || isIpadDesktopMode;

  const isChromeIos = /CriOS/i.test(ua);
  const isFirefoxIos = /FxiOS/i.test(ua);
  const isEdgeIos = /EdgiOS/i.test(ua);
  const isOperaOrDdg = /OPiOS|Ddg/i.test(ua);
  const isInAppBrowser =
    isIos &&
    /FBAN|FBAV|Instagram|musical_ly|BytedanceWebview|LinkedInApp|Line\/|Snapchat|Twitter|MicroMessenger/i.test(
      ua,
    );

  const isSafari =
    isIos &&
    /Safari/i.test(ua) &&
    !isChromeIos &&
    !isFirefoxIos &&
    !isEdgeIos &&
    !isOperaOrDdg &&
    !isInAppBrowser;

  return {
    isIos,
    isIpadDesktopMode,
    isSafari,
    isChromeIos,
    isFirefoxIos,
    isEdgeIos,
    isInAppBrowser,
    isStandalone: standalone,
  };
}
