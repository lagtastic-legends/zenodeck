setTimeout(() => { console.error("TIMEOUT"); process.exit(1); }, 20000).unref();

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildIosProfileApiPath,
  buildIosWebClipProfileXml,
  DEFAULT_IOS_ORIGIN,
  detectIosEnvironment,
  extractEmbeddedIconBase64FromMobileconfig,
  IOS_PROFILE_UUID,
  IOS_WEBCLIP_UUID,
  sanitizeProfileFilename,
  sanitizeProfileLabel,
  validateIosProfileUrl,
} from "../src/lib/ios/mobileconfig";
import { GET as getIosProfile } from "../src/app/api/ios-profile/route";
import { resolveInitialViewFromLocation } from "../src/lib/navigation/nav-store";

async function main() {
  const root = process.cwd();

  // 1. Validate static public/zenodeck.mobileconfig plist + IgnoreManifestScope
  const staticMobileconfig = readFileSync(
    join(root, "public", "zenodeck.mobileconfig"),
    "utf8",
  );
  assert.ok(staticMobileconfig.includes("<key>IgnoreManifestScope</key>"));
  assert.ok(staticMobileconfig.includes("<key>FullScreen</key>"));
  assert.ok(staticMobileconfig.includes("<key>IsRemovable</key>"));
  assert.ok(staticMobileconfig.includes("<string>com.apple.webClip.managed</string>"));
  assert.ok(staticMobileconfig.includes("<string>https://omni-tool-two.vercel.app</string>"));
  const embeddedIcon = extractEmbeddedIconBase64FromMobileconfig(staticMobileconfig);
  assert.ok(embeddedIcon && embeddedIcon.length > 5000, "Embedded PNG icon base64 should exist");

  // 2. Validate buildIosWebClipProfileXml (canonical default & XML injection protection)
  const defaultXml = buildIosWebClipProfileXml({
    url: DEFAULT_IOS_ORIGIN,
    iconBase64: embeddedIcon,
  });
  assert.ok(defaultXml.includes(IOS_PROFILE_UUID));
  assert.ok(defaultXml.includes(IOS_WEBCLIP_UUID));
  assert.ok(defaultXml.includes("<key>IgnoreManifestScope</key>"));

  const hostileXml = buildIosWebClipProfileXml({
    label: "Evil</string><script>alert(1)</script>",
    url: `${DEFAULT_IOS_ORIGIN}/?tool=image-compressor`,
    fullscreen: false,
    ignoreScope: true,
    removable: false,
    iconBase64: embeddedIcon,
  });
  assert.ok(!hostileXml.includes("<script>"), "Must escape HTML/XML angle brackets in label");
  assert.ok(!hostileXml.includes("</string><script>"), "Must prevent closing plist string tag");
  assert.ok(hostileXml.includes("&lt;/string&gt;&lt;script&gt;"));
  assert.ok(!hostileXml.includes(IOS_PROFILE_UUID), "Custom clip must derive distinct UUID");

  // 3. Validate strict URL / Origin security
  assert.equal(validateIosProfileUrl(undefined).url, "https://omni-tool-two.vercel.app/");
  assert.equal(
    validateIosProfileUrl(null, null, "image-compressor").url,
    "https://omni-tool-two.vercel.app/?tool=image-compressor",
  );
  assert.equal(
    validateIosProfileUrl("/?foo=1", null, "audio-studio").url,
    "https://omni-tool-two.vercel.app/?foo=1&tool=audio-studio",
  );
  assert.equal(
    validateIosProfileUrl("http://localhost:3000/?tool=pdf-merge", "http://localhost:3000").ok,
    true,
  );
  assert.equal(validateIosProfileUrl("https://evil.com/phish", DEFAULT_IOS_ORIGIN).ok, false);
  assert.equal(validateIosProfileUrl("http://omni-tool-two.vercel.app", DEFAULT_IOS_ORIGIN).ok, false);
  assert.equal(validateIosProfileUrl("javascript:alert(1)").ok, false);
  assert.equal(validateIosProfileUrl("data:text/html,<h1>Hi</h1>").ok, false);
  assert.equal(validateIosProfileUrl("//evil.com/phish").ok, false);
  assert.equal(
    validateIosProfileUrl("https://user:pass@omni-tool-two.vercel.app").ok,
    false,
  );
  assert.equal(validateIosProfileUrl("null").ok, false);

  // 4. Validate filename & label sanitization
  assert.equal(sanitizeProfileLabel("  Zeno\u0007   Compressor  "), "Zeno Compressor");
  assert.equal(sanitizeProfileFilename("../../etc/passwd"), "etc-passwd.mobileconfig");
  assert.equal(
    buildIosProfileApiPath({ label: "Image Shrink", tool: "image-compressor", removable: false }),
    "/api/ios-profile?label=Image+Shrink&tool=image-compressor&removable=false",
  );

  // 5. Validate iOS / Safari vs Chrome / In-App detection
  const safariPhone = detectIosEnvironment(
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
    5,
    false,
  );
  assert.deepEqual(
    { isIos: safariPhone.isIos, isSafari: safariPhone.isSafari, isChromeIos: safariPhone.isChromeIos },
    { isIos: true, isSafari: true, isChromeIos: false },
  );

  const chromePhone = detectIosEnvironment(
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
    5,
    false,
  );
  assert.deepEqual(
    { isIos: chromePhone.isIos, isSafari: chromePhone.isSafari, isChromeIos: chromePhone.isChromeIos },
    { isIos: true, isSafari: false, isChromeIos: true },
  );

  const ipadDesktop = detectIosEnvironment(
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
    5,
    false,
  );
  assert.equal(ipadDesktop.isIos, true);
  assert.equal(ipadDesktop.isIpadDesktopMode, true);
  assert.equal(ipadDesktop.isSafari, true);

  const androidPhone = detectIosEnvironment(
    "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    5,
    false,
  );
  assert.equal(androidPhone.isIos, false);

  // 6. Test live /api/ios-profile GET route handler
  const defaultRes = await getIosProfile(
    new Request("https://omni-tool-two.vercel.app/api/ios-profile"),
  );
  assert.equal(defaultRes.status, 200);
  assert.ok(defaultRes.headers.get("content-type")?.includes("application/x-apple-aspen-config"));
  assert.equal(
    defaultRes.headers.get("content-disposition"),
    'attachment; filename="zenodeck.mobileconfig"',
  );
  assert.ok(defaultRes.headers.get("cache-control")?.includes("no-store"));
  const defaultResBody = await defaultRes.text();
  assert.ok(defaultResBody.includes("<key>IgnoreManifestScope</key>"));
  assert.ok(defaultResBody.includes("<key>Icon</key>"));

  const customRes = await getIosProfile(
    new Request(
      "https://omni-tool-two.vercel.app/api/ios-profile?label=Photo%20Shrink&tool=image-compressor&fullscreen=true&ignoreScope=true&removable=false",
    ),
  );
  assert.equal(customRes.status, 200);
  assert.equal(
    customRes.headers.get("content-disposition"),
    'attachment; filename="photo-shrink.mobileconfig"',
  );
  const customResBody = await customRes.text();
  assert.ok(customResBody.includes("<string>Photo Shrink</string>"));
  assert.ok(
    customResBody.includes(
      "<string>https://omni-tool-two.vercel.app/?tool=image-compressor</string>",
    ),
  );
  assert.ok(/<key>IsRemovable<\/key>\s*<false\/>/.test(customResBody));

  const badRes = await getIosProfile(
    new Request("https://omni-tool-two.vercel.app/api/ios-profile?url=https://evil.com"),
  );
  assert.equal(badRes.status, 400);

  // 7. Test URL query ?tool= deep-link routing + Apple PWA metadata & Safari link attributes
  assert.equal(resolveInitialViewFromLocation("?tool=image-compressor", ""), "image-compressor");
  assert.equal(resolveInitialViewFromLocation("?tool=video-editor", ""), "video-converter");
  assert.equal(
    resolveInitialViewFromLocation("?tool=image-compressor", "#audio-studio"),
    "audio-studio",
  );
  assert.equal(resolveInitialViewFromLocation("?tool=../../etc/passwd", ""), "dashboard");

  const layoutSrc = readFileSync(join(root, "src", "app", "layout.tsx"), "utf8");
  assert.ok(layoutSrc.includes("appleWebApp:"));
  assert.ok(layoutSrc.includes("/icons/icon-192.png"));

  const iosCardSrc = readFileSync(
    join(root, "src", "components", "dialogs", "ios-profile-card.tsx"),
    "utf8",
  );
  assert.ok(iosCardSrc.includes("href={profileHref}"));
  // Primary iOS Safari install <a> must NOT carry a download attribute
  const anchorMatch = iosCardSrc.match(/<a\b[\s\S]*?>/);
  assert.ok(anchorMatch && !/\bdownload\b/.test(anchorMatch[0]));

  const modalSrc = readFileSync(
    join(root, "src", "components", "dialogs", "app-download-modal.tsx"),
    "utf8",
  );
  assert.ok(modalSrc.includes("<IosProfileCard"));
  assert.ok(modalSrc.includes("supportsNativeWebInstall"));

  console.log("PASS: iOS Profile Configuration (.mobileconfig, API, Metadata, Deep Links, UI) verified.");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
