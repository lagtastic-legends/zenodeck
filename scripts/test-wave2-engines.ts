setTimeout(() => { console.error("TIMEOUT"); process.exit(1); }, 30000).unref();

import assert from "node:assert/strict";
import {
  formatCodeSnippet,
  computeLineDiffReport,
  jsonToTypeScriptInterface,
  htmlToJsx,
  calculateCssSpecificity,
  encodeBase64Utf8,
  decodeBase64Utf8,
  encodeBase32,
  decodeBase32,
  encodeBase58,
  textToRadix,
  hexToTextUtf8,
  chmodToSymbolic,
  testRegexMatches,
  computeIpv4Subnet,
  cleanTrackingUrls,
} from "../src/lib/dev/dev-tools-engine";
import {
  convertDataFormat,
  flattenJsonObject,
  unflattenJsonObject,
  cleanDeduplicateCsv,
  buildCsvPivotSummary,
  computeStatisticsSummary,
  computeLinearRegression,
  buildXlsxBlobFromRows,
  readXlsxBufferToRows,
} from "../src/lib/data/data-studio-engine";
import {
  encryptBytesAesGcm,
  decryptBytesAesGcm,
  computeMultiHashes,
  identifyHashFormat,
  signJwtHs256,
  decodeJwtParts,
  generateTotpCode,
  isValidLuhnNumber,
  detectHomoglyphAndUrlRisk,
  redactSensitivePii,
} from "../src/lib/security/security-crypto-engine";

async function main() {
  // 1. Developer Formatters, Diff & Codecs
  assert.ok(formatCodeSnippet('{"b":1}', "json").includes("\n"));
  assert.equal(formatCodeSnippet('{ "a" : 1 }', "json", true), '{"a":1}');
  assert.ok(formatCodeSnippet("select id,name from users where active=1", "sql").includes("SELECT"));
  assert.ok(computeLineDiffReport("a\nb", "a\nc").unified.includes("+ c"));
  assert.ok(jsonToTypeScriptInterface('{"id":1,"name":"ok"}', "User").includes("export interface User"));
  assert.ok(htmlToJsx('<div class="card"><br></div>').includes('className="card"'));
  assert.equal(calculateCssSpecificity("#app .card > button:hover").tuple, "(1, 2, 1)");

  const utf8Sample = "ZenoDeck 🚀 UTF-8";
  assert.equal(decodeBase64Utf8(encodeBase64Utf8(utf8Sample)), utf8Sample);
  assert.equal(new TextDecoder().decode(decodeBase32(encodeBase32(new TextEncoder().encode("abc")))), "abc");
  assert.equal(encodeBase58(new Uint8Array([0, 1, 2])).startsWith("1"), true);
  assert.equal(hexToTextUtf8(textToRadix("hi", 16)), "hi");
  assert.equal(chmodToSymbolic("0755").symbolic, "rwxr-xr-x");

  assert.equal(testRegexMatches("(\\d+)", "g", "v10 and v42").matches.length, 2);
  const sub = computeIpv4Subnet("192.168.10.42/24");
  assert.equal(sub.network, "192.168.10.0");
  assert.equal(sub.broadcast, "192.168.10.255");
  assert.equal(sub.usableHosts, 254);
  assert.equal(cleanTrackingUrls("https://x.com/p?a=1&utm_source=fb&gclid=9").cleanedUrl, "https://x.com/p?a=1");

  // 2. Data Conversions, CSV Pivot & Stats
  const sampleCsv = "id,team,pts\n1,A,10\n1,A,10\n2,B,20";
  const yamlOut = convertDataFormat(sampleCsv, "csv", "yaml");
  const roundCsv = convertDataFormat(yamlOut, "yaml", "csv");
  assert.ok(roundCsv.includes("team") && roundCsv.includes("20"));
  const tomlOut = convertDataFormat('{"port":3000,"host":"localhost"}', "json", "toml");
  assert.ok(tomlOut.includes("port = 3000"));
  const deduped = cleanDeduplicateCsv(sampleCsv, { dedupe: true });
  assert.equal(deduped.split(/\r?\n/).filter(Boolean).length, 3);
  const pivot = buildCsvPivotSummary(deduped, "team", "pts");
  assert.equal(pivot.length, 2);

  const flat = flattenJsonObject({ user: { tags: ["dev", "ops"] } });
  assert.equal(flat["user.tags[1]"], "ops");
  assert.deepEqual(unflattenJsonObject({ a_b: 1, "u.x": 2 }), { a_b: 1, u: { x: 2 } });

  const st = computeStatisticsSummary([10, 20, 30, 40], 75);
  assert.equal(st.mean, 25);
  assert.equal(st.median, 25);
  assert.equal(computeLinearRegression([{ x: 1, y: 2 }, { x: 2, y: 4 }]).slope, 2);

  // Real XLSX workbook blob export & read-back round-trip
  const xlsxBlob = await buildXlsxBlobFromRows([{ id: 1, name: "Alice" }]);
  assert.ok(xlsxBlob instanceof Blob && xlsxBlob.size > 500, `Expected valid XLSX blob >500 B, got ${xlsxBlob.size}`);
  const xlsxBack = await readXlsxBufferToRows(xlsxBlob);
  assert.deepEqual(xlsxBack, [{ id: 1, name: "Alice" }]);

  // 3. Security AEAD AES-256-GCM, Hashing, JWT & TOTP
  const plain = new TextEncoder().encode("secret zenodeck payload");
  const cipher = await encryptBytesAesGcm(plain, "strong-key");
  const dec = await decryptBytesAesGcm(cipher, "strong-key");
  assert.equal(new TextDecoder().decode(dec), "secret zenodeck payload");

  const hashes = computeMultiHashes(new TextEncoder().encode("abc"), "k");
  assert.equal(hashes.sha256, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.ok(identifyHashFormat(hashes.sha256)[0].includes("SHA-256"));

  const jwt = signJwtHs256({ sub: "u1", exp: Math.floor(Date.now() / 1000) + 3600 }, "s1");
  assert.equal(decodeJwtParts(jwt).payload.sub, "u1");
  assert.equal(generateTotpCode("JBSWY3DPEHPK3PXP").token.length, 6);
  assert.equal(isValidLuhnNumber("4532015112830366"), true);
  assert.equal(detectHomoglyphAndUrlRisk("https://раypal.com").mixedScripts, true);
  assert.ok(
    detectHomoglyphAndUrlRisk("Check https://user:pass@xn--pple-43d.com/login").warnings.some((w) =>
      w.includes("userinfo"),
    ),
  );
  assert.ok(redactSensitivePii("Contact alice@example.com or 555-123-4567").includes("[REDACTED_EMAIL]"));
  assert.ok(redactSensitivePii("Call 555-123-4567").includes("[REDACTED_PHONE]"));

  console.log("✅ PASSED: All Wave 2 Developer, Data, Statistics, and Security/Crypto assertions passed!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
