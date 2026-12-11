import assert from "node:assert/strict";
import {
  buildInvoicePdfBytes,
  calculateCompoundInterest,
  calculateLoanAmortization,
  convertUnitValue,
  dateDifferenceReport,
  evalBigIntOp,
  evaluateMathExpression,
  gcd,
  isPrimeNumber,
  lcm,
  simplifyFraction,
  solveQuadratic,
  toRomanNumeral,
  validateIbanMod97,
} from "../src/lib/calc/calc-finance-engine";
import {
  analyzeHeadline,
  analyzeKeywordDensity,
  formatYoutubeChapters,
  generateJsonLdSchema,
  generateRobotsTxt,
  generateSeoMetaHtml,
  generateSitemapXml,
  splitThreadPosts,
  stripFancyUnicodeToPlain,
  stylizeUnicodeText,
} from "../src/lib/social/social-seo-engine";

async function runWave4Tests() {
  // 1. Safe Math Parser (NO eval)
  assert.equal(evaluateMathExpression("(12 * 8) + sqrt(144) - sin(0)"), 108);
  assert.equal(evaluateMathExpression("2^10 + 100"), 1124);
  assert.throws(() => evaluateMathExpression("process.exit(1)"), /Unexpected|Unknown/);
  assert.throws(() => evaluateMathExpression("eval(1)"), /Unknown/);
  assert.throws(() => evaluateMathExpression("1 / 0"), /Division by zero/);

  // 2. BigInt precision, fractions, GCD/LCM, primes, quadratic, Roman
  assert.equal(evalBigIntOp("999999999999999999999", "add", "1"), "1000000000000000000000");
  assert.equal(evalBigIntOp("2", "pow", "64"), "18446744073709551616");
  assert.equal(toRomanNumeral(2026), "MMXXVI");
  assert.deepEqual(simplifyFraction(48, 64), { num: 3, den: 4 });
  assert.equal(gcd(48, 64), 16);
  assert.equal(lcm(12, 18), 36);
  assert.equal(isPrimeNumber(97), true);
  assert.equal(isPrimeNumber(99), false);

  const quad = solveQuadratic(1, -5, 6);
  assert.equal(quad.discriminant, 1);
  assert.deepEqual(quad.roots, ["3.000000", "2.000000"]);

  // 3. Unit conversions & dates
  assert.equal(convertUnitValue(100, "temperature", "C", "F"), 212);
  assert.equal(Math.round(convertUnitValue(1, "length", "km", "m")), 1000);
  const diff = dateDifferenceReport("2026-01-01", "2026-01-08");
  assert.equal(diff.totalDays, 7);
  assert.equal(diff.weekdays, 6);

  // 4. Loans, compound interest, IBAN & Invoice PDF
  const loan = calculateLoanAmortization(10000, 0, 10);
  assert.equal(loan.monthlyPayment, 1000);
  assert.equal(loan.schedule[loan.schedule.length - 1].balance, 0);

  const comp = calculateCompoundInterest(1000, 0, 10, 5);
  assert.ok(comp.futureValue > 1600);

  assert.equal(validateIbanMod97("DE89370400440532013000"), true);
  assert.equal(validateIbanMod97("DE89370400440532013001"), false);

  const pdfBytes = await buildInvoicePdfBytes({
    title: "Invoice",
    invoiceNo: "INV-1",
    fromName: "ZenoDeck",
    toName: "Client",
    currency: "$",
    taxPct: 10,
    items: [{ description: "Audit", qty: 2, unitPrice: 100 }],
  });
  const pdfSig = new TextDecoder().decode(pdfBytes.subarray(0, 5));
  assert.equal(pdfSig, "%PDF-");

  // 5. Social & SEO Engine
  const head = analyzeHeadline("7 Proven Ways to Run Local Privacy Tools Without Server");
  assert.ok(head.score >= 70);
  const kd = analyzeKeywordDensity("privacy tools local privacy engine local", 3);
  assert.equal(kd.topKeywords[0].keyword, "privacy");

  const thread = splitThreadPosts("One two three four five six seven eight nine ten eleven twelve", 45);
  assert.ok(thread.length >= 2);
  assert.ok(thread[0].endsWith(`[1/${thread.length}]`));

  const yt = formatYoutubeChapters("00:00 Intro\n02:15 Demo");
  assert.equal(yt.validStart, true);

  const bold = stylizeUnicodeText("ZenoDeck", "bold");
  assert.notEqual(bold, "ZenoDeck");
  assert.equal(stripFancyUnicodeToPlain(bold), "ZenoDeck");

  const meta = generateSeoMetaHtml({
    title: 'Zeno "Pro"',
    description: "Safe <script> check",
    url: "https://zenodeck.local",
  });
  assert.ok(!meta.includes("<script>"));
  assert.ok(meta.includes("&lt;script&gt;"));

  const sitemap = generateSitemapXml(["https://zenodeck.local/"]);
  assert.ok(sitemap.includes("<loc>https://zenodeck.local/</loc>"));
  const robots = generateRobotsTxt({ allowAll: true, sitemapUrl: "https://zenodeck.local/sitemap.xml" });
  assert.ok(robots.includes("Allow: /"));
  const jsonLd = generateJsonLdSchema({ type: "WebApplication", name: "ZenoDeck", url: "https://zenodeck.local", description: "App" });
  assert.equal(JSON.parse(jsonLd)["@type"], "WebApplication");

  console.log("✅ PASSED: All Wave 4 Math, Units, Business Finance & Social SEO assertions passed!");
}

runWave4Tests().catch((err) => {
  console.error("❌ FAILED Wave 4 tests:", err);
  process.exit(1);
});
