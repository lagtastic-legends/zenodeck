import fs from "node:fs";
import path from "node:path";
import { fetchSafeMediaStream } from "../src/lib/media/stream-security";
import { zenoTapDb } from "../src/lib/zenotap/db";
import { WasmMP4Demuxer } from "../src/lib/video-engine/demuxer";

function assert(condition: unknown, msg: string) {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
  console.log(`  ✓ ${msg}`);
}

const safetyTimer = setTimeout(() => {
  console.error("TIMEOUT: test-codebase-hardening-v2 exceeded 20s");
  process.exit(1);
}, 20_000);
safetyTimer.unref();

async function runTests() {
  console.log("==================================================");
  console.log("🛡️ RUNNING CODEBASE HARDENING & HYGIENE V2 SUITE");
  console.log("==================================================");

  // 1. SSRF Redirect Hop Enforcement & Cleanup in fetchSafeMediaStream
  console.log("\n[1] fetchSafeMediaStream Redirect & SSRF Guard");
  const originalFetch = globalThis.fetch;
  const fetchedUrls: string[] = [];

  try {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const targetUrl = String(input);
      fetchedUrls.push(targetUrl);

      if (targetUrl.includes("redirect-to-loopback")) {
        return new Response(null, {
          status: 302,
          headers: { location: "http://127.0.0.1:8080/internal-admin" },
        });
      }
      if (targetUrl.includes("redirect-to-metadata")) {
        return new Response(null, {
          status: 302,
          headers: { location: "http://169.254.169.254/latest/meta-data/" },
        });
      }
      if (targetUrl.includes("redirect-loop")) {
        return new Response(null, {
          status: 302,
          headers: { location: "https://rr2---sn-4g5ednsz.googlevideo.com/redirect-loop" },
        });
      }
      return new Response("ok-stream", { status: 200 });
    }) as typeof fetch;

    // 1a. Allowed CDN direct 200
    fetchedUrls.length = 0;
    const okRes = await fetchSafeMediaStream(
      "https://rr1---sn-4g5ednsz.googlevideo.com/videoplayback?id=abc",
      { timeoutMs: 2000 }
    );
    assert(okRes !== null && okRes.status === 200, "Allowed CDN stream returns 200");
    assert(fetchedUrls.length === 1, "Single hop fetch executed cleanly");

    // 1b. Direct loopback rejected before fetch
    fetchedUrls.length = 0;
    let directBlocked = false;
    try {
      await fetchSafeMediaStream("http://127.0.0.1/secret");
    } catch (err) {
      directBlocked = err instanceof Error && err.message.includes("Forbidden");
    }
    assert(directBlocked && fetchedUrls.length === 0, "Direct private/loopback URL blocked before network call");

    // 1c. 302 redirect to loopback blocked before hopping
    fetchedUrls.length = 0;
    let redirectLoopbackBlocked = false;
    try {
      await fetchSafeMediaStream("https://rr1---sn-4g5ednsz.googlevideo.com/redirect-to-loopback");
    } catch (err) {
      redirectLoopbackBlocked = err instanceof Error && err.message.includes("Forbidden");
    }
    assert(
      redirectLoopbackBlocked && fetchedUrls.every((u) => !u.includes("127.0.0.1")),
      "HTTP 302 redirect to 127.0.0.1 blocked before following Location header"
    );

    // 1d. 302 redirect to cloud metadata IP blocked before hopping
    fetchedUrls.length = 0;
    let redirectMetadataBlocked = false;
    try {
      await fetchSafeMediaStream("https://rr1---sn-4g5ednsz.googlevideo.com/redirect-to-metadata");
    } catch (err) {
      redirectMetadataBlocked = err instanceof Error && err.message.includes("Forbidden");
    }
    assert(
      redirectMetadataBlocked && fetchedUrls.every((u) => !u.includes("169.254.169.254")),
      "HTTP 302 redirect to cloud metadata IP blocked before following Location header"
    );

    // 1e. Exceeding maxHops returns null
    const loopRes = await fetchSafeMediaStream(
      "https://rr1---sn-4g5ednsz.googlevideo.com/redirect-loop",
      { maxHops: 2 }
    );
    assert(loopRes === null, "Infinite redirect chain terminates safely at maxHops and returns null");
  } finally {
    globalThis.fetch = originalFetch;
  }

  // 2. ZenoTap SQLite Atomic Transaction & CSPRNG Link ID
  console.log("\n[2] ZenoTap Transactional Pair Code & CSPRNG ID");
  const testUserId = `hardening_v2_${Date.now()}`;
  const pairCode = "847291";
  const linkId = zenoTapDb.createPairCode(testUserId, pairCode, Date.now() + 60_000);
  assert(
    /^link_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(linkId),
    "createPairCode generates CSPRNG UUID link_ ID"
  );
  const status = zenoTapDb.checkPairStatus(linkId);
  assert(
    status !== null && status.confirmed === false && status.expired === false,
    "createPairCode persists atomically and resolves via checkPairStatus"
  );

  // 3. WasmMP4Demuxer Fail-Fast on Empty / Fragmented MP4
  console.log("\n[3] WasmMP4Demuxer No-Mock Fail-Fast Check");
  const demuxer = new WasmMP4Demuxer();
  await demuxer.load(new Uint8Array(16).buffer);
  let demuxerRejected = false;
  try {
    await demuxer.extractChunks(() => {});
  } catch (err) {
    demuxerRejected =
      err instanceof Error && err.message.includes("MP4 sample table missing or fragmented");
  }
  assert(demuxerRejected, "WasmMP4Demuxer rejects sampleless buffers instead of synthesizing mock chunks");
  demuxer.dispose();

  // 4. Static Security & Hygiene Invariants Across Modified Routes
  console.log("\n[4] Static Route & Auth Hygiene Verification");
  const readRel = (relPath: string) => fs.readFileSync(path.join(process.cwd(), relPath), "utf8");

  const mediaDownloadSrc = readRel("src/app/api/media/download/route.ts");
  assert(mediaDownloadSrc.includes("fetchSafeMediaStream("), "media/download route uses fetchSafeMediaStream");
  assert(mediaDownloadSrc.includes("isAllowedStreamHost("), "media/download preserves explicit isAllowedStreamHost gate");

  const ytStreamSrc = readRel("src/app/api/youtube/stream/route.ts");
  assert(ytStreamSrc.includes("fetchSafeMediaStream("), "youtube/stream route delegates redirects to fetchSafeMediaStream");

  const dbSrc = readRel("src/lib/zenotap/db.ts");
  assert(dbSrc.includes("BEGIN IMMEDIATE;") && dbSrc.includes("ROLLBACK;"), "zenotap/db createPairCode uses BEGIN IMMEDIATE/ROLLBACK");

  const uploadSrc = readRel("src/app/api/zenotap/v1/deck/upload/route.ts");
  assert(
    uploadSrc.includes("MAX_HARD_UPLOAD_BYTES") && uploadSrc.includes("buffer.length > ticketPayload.maxSizeBytes"),
    "zenotap deck upload enforces pre-consumption and post-buffer byte caps"
  );

  const deckRouteSrc = readRel("src/app/api/zenotap/v1/deck/route.ts");
  assert(
    deckRouteSrc.includes("path.basename(target.filename)") && deckRouteSrc.includes("uploadRoot + path.sep"),
    "zenotap deck delete confines file cleanup within uploadRoot"
  );

  const authSrc = readRel("src/lib/auth/auth-context.tsx");
  assert(
    !authSrc.includes("STORAGE_MOCK_USER") && !authSrc.includes("omni_mock_user"),
    "Dead STORAGE_MOCK_USER session fallback removed from auth-context.tsx"
  );

  console.log("\n✅ All Codebase Hardening & Hygiene V2 assertions passed!");
  clearTimeout(safetyTimer);
  process.exit(0);
}

runTests().catch((err) => {
  console.error("\n❌ Hardening V2 Test Failed:", err);
  clearTimeout(safetyTimer);
  process.exit(1);
});
