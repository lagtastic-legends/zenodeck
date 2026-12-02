setTimeout(() => { console.error("TIMEOUT"); process.exit(1); }, 20000).unref();

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { zenoTapSecurity } from "../src/lib/zenotap/security";
import { getMediaUpstreamReferer, isYouTubeUrl } from "../src/lib/media/stream-security";
import { POST as aiPost } from "../src/app/api/ai/route";
import { GET as pairGet } from "../src/app/api/zenotap/v1/device/pair/route";

async function main() {
  const root = path.resolve(__dirname, "..");

  // 1. ZenoTap origin validation & secret / rate-limit bounds
  const spoofReq1 = new NextRequest("https://omni-tool-two.vercel.app/api/zenotap/v1/device/pair", {
    headers: { origin: "https://evil-vercel.app", host: "omni-tool-two.vercel.app" },
  });
  const spoofReq2 = new NextRequest("https://omni-tool-two.vercel.app/api/zenotap/v1/device/pair", {
    headers: { origin: "https://omni-tool-two.vercel.app.attacker.com", host: "omni-tool-two.vercel.app" },
  });
  const opaqueReq = new NextRequest("https://omni-tool-two.vercel.app/api/zenotap/v1/device/pair", {
    headers: { origin: "null", host: "omni-tool-two.vercel.app" },
  });
  const validProdReq = new NextRequest("https://omni-tool-two.vercel.app/api/zenotap/v1/device/pair", {
    headers: { origin: "https://omni-tool-two.vercel.app", host: "omni-tool-two.vercel.app" },
  });
  const validCapReq = new NextRequest("https://omni-tool-two.vercel.app/api/zenotap/v1/device/pair", {
    headers: { origin: "capacitor://localhost", host: "omni-tool-two.vercel.app" },
  });

  assert.equal(zenoTapSecurity.isAllowedOrigin(spoofReq1), false, "Must reject substring vercel.app spoof");
  assert.equal(zenoTapSecurity.isAllowedOrigin(spoofReq2), false, "Must reject prefix domain spoof");
  assert.equal(zenoTapSecurity.isAllowedOrigin(opaqueReq), false, "Must reject opaque null origin");
  assert.equal(zenoTapSecurity.isAllowedOrigin(validProdReq), true, "Must allow official production origin");
  assert.equal(zenoTapSecurity.isAllowedOrigin(validCapReq), true, "Must allow Capacitor mobile origin");

  const securitySrc = fs.readFileSync(path.join(root, "src/lib/zenotap/security.ts"), "utf8");
  assert.ok(!securitySrc.includes("DEFAULT_SECRET"), "No hardcoded DEFAULT_SECRET literal allowed");
  assert.ok(securitySrc.includes("crypto.randomBytes(32)"), "Ephemeral CSPRNG secret required when env unset");

  for (let i = 0; i < 5500; i++) {
    zenoTapSecurity.checkRateLimit(`burst-key-${i}`, 5, 100);
  }
  assert.equal(
    zenoTapSecurity.checkRateLimit("burst-final", 1, 60_000).allowed,
    true,
    "Rate limiter stays functional after high-cardinality burst eviction"
  );

  // 2. Media stream security (strict hostname check)
  assert.equal(isYouTubeUrl("https://evil.com/?q=youtube.com"), false, "Query substring must not match YouTube");
  assert.equal(isYouTubeUrl("https://youtu.be/rxwTkp_xHSE"), true, "Official youtu.be matches");
  assert.equal(getMediaUpstreamReferer("https://evil.com/?q=tiktok"), null, "Query substring must not match TikTok Referer");
  assert.equal(
    getMediaUpstreamReferer("https://v16.tiktokcdn.com/video.mp4"),
    "https://www.tiktok.com/",
    "Official TikTok CDN receives TikTok Referer"
  );

  const mediaDownloadSrc = fs.readFileSync(path.join(root, "src/app/api/media/download/route.ts"), "utf8");
  assert.ok(mediaDownloadSrc.includes("isAllowedStreamHost("), "Media download must enforce isAllowedStreamHost");

  // 3. AI API validation & key transport hygiene
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "dummy-local-test-key";
  try {
    const malformedRes = await aiPost(
      new Request("https://omni-tool-two.vercel.app/api/ai", {
        method: "POST",
        headers: { "x-real-ip": "198.51.100.10", "content-type": "application/json" },
        body: "{bad json",
      }),
    );
    assert.equal(malformedRes.status, 400, "Malformed JSON returns 400");

    const emptyContentsRes = await aiPost(
      new Request("https://omni-tool-two.vercel.app/api/ai", {
        method: "POST",
        headers: { "x-real-ip": "198.51.100.11", "content-type": "application/json" },
        body: JSON.stringify({ contents: [] }),
      }),
    );
    assert.equal(emptyContentsRes.status, 400, "Empty contents array returns 400");

    const oversizedRes = await aiPost(
      new Request("https://omni-tool-two.vercel.app/api/ai", {
        method: "POST",
        headers: { "x-real-ip": "198.51.100.12", "content-type": "application/json" },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "a".repeat(70_000) }] }] }),
      }),
    );
    assert.equal(oversizedRes.status, 413, "Oversized >64KB AI body returns 413");

    for (let i = 0; i < 20; i++) {
      await aiPost(
        new Request("https://omni-tool-two.vercel.app/api/ai", {
          method: "POST",
          headers: { "x-real-ip": "198.51.100.99", "content-type": "application/json" },
          body: JSON.stringify({ contents: [] }),
        }),
      );
    }
    const throttledAi = await aiPost(
      new Request("https://omni-tool-two.vercel.app/api/ai", {
        method: "POST",
        headers: { "x-real-ip": "198.51.100.99", "content-type": "application/json" },
        body: JSON.stringify({ contents: [] }),
      }),
    );
    assert.equal(throttledAi.status, 429, "AI endpoint rate limits repeated bursts with 429");
  } finally {
    if (prevGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGeminiKey;
  }

  const aiSrc = fs.readFileSync(path.join(root, "src/app/api/ai/route.ts"), "utf8");
  assert.ok(aiSrc.includes("x-goog-api-key"), "Gemini key passed in header, not URL");
  assert.ok(!aiSrc.includes("?key=${apiKey}"), "Gemini key must not appear in URL query string");
  assert.ok(aiSrc.includes("AbortSignal.timeout"), "AI fetch must enforce timeout");

  // 4. Pairing CSPRNG & GET polling rate limit
  const pairSrc = fs.readFileSync(path.join(root, "src/app/api/zenotap/v1/device/pair/route.ts"), "utf8");
  assert.ok(pairSrc.includes("crypto.randomInt(100000, 1000000)"), "Pair code must use CSPRNG crypto.randomInt");
  assert.ok(!pairSrc.includes("Math.random()"), "Pair code must not use Math.random()");
  for (let i = 0; i < 30; i++) {
    await pairGet(
      new NextRequest("https://omni-tool-two.vercel.app/api/zenotap/v1/device/pair?pairCode=999999", {
        headers: { "x-forwarded-for": "203.0.113.44" },
      }),
    );
  }
  const throttledPairGet = await pairGet(
    new NextRequest("https://omni-tool-two.vercel.app/api/zenotap/v1/device/pair?pairCode=999999", {
      headers: { "x-forwarded-for": "203.0.113.44" },
    }),
  );
  assert.equal(throttledPairGet.status, 429, "Pairing polling GET rate-limited after 30 requests/min");

  // 5. Security headers & AndroidManifest
  const nextConfigSrc = fs.readFileSync(path.join(root, "next.config.ts"), "utf8");
  assert.ok(nextConfigSrc.includes("X-Content-Type-Options"), "next.config.ts sets X-Content-Type-Options");
  assert.ok(nextConfigSrc.includes("Referrer-Policy"), "next.config.ts sets Referrer-Policy");
  assert.ok(nextConfigSrc.includes("Permissions-Policy"), "next.config.ts sets Permissions-Policy");
  assert.ok(nextConfigSrc.includes("optimizePackageImports"), "next.config.ts enables optimizePackageImports");

  const manifestXml = fs.readFileSync(path.join(root, "android/app/src/main/AndroidManifest.xml"), "utf8");
  assert.ok(manifestXml.includes('android:allowBackup="false"'), "AndroidManifest sets allowBackup=false");

  // 6. Performance & UI/UX Accessibility hardening
  const hapticsSrc = fs.readFileSync(path.join(root, "src/hooks/use-haptics.ts"), "utf8");
  assert.ok(hapticsSrc.includes("useMemo("), "useHaptics stabilizes returned API object with useMemo");

  const lottieSrc = fs.readFileSync(path.join(root, "src/components/ui/search-lottie-icon.tsx"), "utf8");
  assert.ok(!/^import\s+searchAnimationData\b/m.test(lottieSrc), "SearchLottieIcon must not eagerly import search-lottie.json");
  assert.ok(lottieSrc.includes('import("@/lib/animations/search-lottie.json")'), "SearchLottieIcon lazy-loads JSON on demand");

  const shellSrc = fs.readFileSync(path.join(root, "src/components/shell/app-shell.tsx"), "utf8");
  assert.ok(shellSrc.includes("zeno-skip-link") && shellSrc.includes('id="main-content"'), "AppShell includes skip link & main landmark");
  assert.ok(shellSrc.includes('id="zeno-app-root"'), "AppShell provides #zeno-app-root inert container");
  assert.ok(!shellSrc.includes("AudioEffectsPanel"), "AppShell dead AudioEffectsPanel lazy import removed");

  const modalSrc = fs.readFileSync(path.join(root, "src/components/ui/zeno-modal.tsx"), "utf8");
  assert.ok(modalSrc.includes("aria-labelledby={headingId}"), "ZenoModal labels dialog via headingId");
  assert.ok(modalSrc.includes("activeModalStack") && modalSrc.includes("syncBackgroundInert"), "ZenoModal uses ref-counted stack and inert background");
  assert.ok(!modalSrc.includes("document.body.style.overflow"), "ZenoModal avoids mutating body.style.overflow");

  const cssSrc = fs.readFileSync(path.join(root, "src/app/globals.css"), "utf8");
  assert.ok(cssSrc.includes(".zeno-skip-link:focus-visible"), "globals.css styles skip link on focus-visible");
  assert.ok(cssSrc.includes("dialog:modal") && cssSrc.includes("overscroll-behavior: contain"), "globals.css contains modal overscroll-behavior rules");
  assert.ok(cssSrc.includes(".tool-card-deferred") && cssSrc.includes("contain-intrinsic-size:"), "globals.css pairs content-visibility: auto with contain-intrinsic-size");

  console.log("PASS: Security, Performance, UI/UX, Accessibility & CI Hardening verified (100%).");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
