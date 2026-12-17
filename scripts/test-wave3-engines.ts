import assert from "node:assert/strict";
import {
  analyzeColorString,
  buildHarmonicPalette,
  checkPairWcagContrast,
  generateSvgWavePath,
  kelvinToHex,
  mixTwoColors,
  optimizeSvgString,
  svgToReactComponentCode,
} from "../src/lib/design/design-color-engine";
import {
  analyzeTextMetrics,
  cleanTextTransforms,
  convertTextCase,
  extractTextEntities,
  htmlToMarkdownBasic,
  markdownGenerateToc,
  rot13Transform,
  runMailMergeTemplate,
  textToBraille,
  textToMorse,
  textToNato,
} from "../src/lib/text/text-writing-engine";

async function runWave3Tests() {
  // 1. Color analysis, WCAG contrast, Kelvin, Palette, Mix
  const c = analyzeColorString("#8b5cf6");
  assert.equal(c.hex, "#8b5cf6");
  assert.ok(c.oklchCss.startsWith("oklch("));
  assert.equal(c.inSrgbGamut, true);
  assert.equal(c.inP3Gamut, true);

  const contrast = checkPairWcagContrast("#ffffff", "#000000");
  assert.equal(contrast.ratio, 21);
  assert.equal(contrast.aaNormal, true);
  assert.equal(contrast.aaaNormal, true);

  const lowContrast = checkPairWcagContrast("#777777", "#888888");
  assert.equal(lowContrast.aaNormal, false);

  const k6500 = kelvinToHex(6500);
  assert.ok(/^#[0-9a-f]{6}$/i.test(k6500));

  const pal = buildHarmonicPalette("#8b5cf6");
  assert.equal(pal.complementary.length, 2);
  assert.equal(pal.analogous.length, 3);
  assert.equal(pal.darkScale.length, 6);

  assert.equal(mixTwoColors("#000000", "#ffffff", 0), "#000000");
  assert.equal(mixTwoColors("#000000", "#ffffff", 1), "#ffffff");

  // 2. SVG optimization, React JSX export & Wave path
  const bloatedSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><!-- comment --><g><rect x="0" y="0" width="100" height="100" fill-rule="evenodd" stroke-width="2" /></g></svg>`;
  const opt = await optimizeSvgString(bloatedSvg);
  assert.ok(opt.newBytes < opt.origBytes, `Expected SVGO compression: ${opt.newBytes} < ${opt.origBytes}`);

  const jsx = svgToReactComponentCode(bloatedSvg, "HeroIcon");
  assert.ok(jsx.includes("function HeroIcon("));
  assert.ok(jsx.includes("fillRule="));
  assert.ok(jsx.includes("strokeWidth="));
  assert.ok(jsx.includes("{...props}"));

  const wave = generateSvgWavePath(1200, 300, 50, 1);
  assert.ok(wave.startsWith("<svg ") && wave.includes("<path d=\"M 0 "));

  // 3. Text writing workbench — all 12 case transforms
  const src = "hello world-testCase_value";
  assert.equal(convertTextCase(src, "camel"), "helloWorldTestCaseValue");
  assert.equal(convertTextCase(src, "pascal"), "HelloWorldTestCaseValue");
  assert.equal(convertTextCase(src, "snake"), "hello_world_test_case_value");
  assert.equal(convertTextCase(src, "kebab"), "hello-world-test-case-value");
  assert.equal(convertTextCase(src, "constant"), "HELLO_WORLD_TEST_CASE_VALUE");
  assert.equal(convertTextCase(src, "dot"), "hello.world.test.case.value");
  assert.equal(convertTextCase(src, "path"), "hello/world/test/case/value");
  assert.equal(convertTextCase(src, "title"), "Hello World Test Case Value");
  assert.equal(convertTextCase("first sentence. second sentence!", "sentence"), "First sentence. Second sentence!");
  assert.equal(convertTextCase(src, "upper"), src.toUpperCase());
  assert.equal(convertTextCase(src, "lower"), src.toLowerCase());
  assert.equal(convertTextCase("Café Crème 2026!", "slug"), "cafe-creme-2026");

  // 4. Text cleaner & line transforms
  const cleaned = cleanTextTransforms("  zeta \r\n\r\n  alpha  \n  zeta  \n\u201cquoted\u201d café ", {
    trimLines: true,
    removeExtraSpaces: true,
    removeEmptyLines: true,
    dedupeLines: true,
    stripDiacritics: true,
    straightQuotes: true,
    sortLines: "asc",
    addLineNumbers: true,
  });
  assert.equal(cleaned, '1. "quoted" cafe\n2. alpha\n3. zeta');

  // 5. Entity extractors
  const entities = extractTextEntities("Mail dev@zenodeck.app or https://zenodeck.app, +1 (555) 123-4567 #offline @zeno 42");
  assert.deepEqual(entities.emails, ["dev@zenodeck.app"]);
  assert.deepEqual(entities.urls, ["https://zenodeck.app"]);
  assert.equal(entities.phones.length, 1);
  assert.deepEqual(entities.hashtags, ["#offline"]);
  assert.deepEqual(entities.mentions, ["@zeno"]);
  assert.ok(entities.numbers.includes("42"));

  // 6. Metrics & Classical ciphers
  const metrics = analyzeTextMetrics("Racecar");
  assert.equal(metrics.isPalindrome, true);
  assert.equal(metrics.words, 1);

  assert.equal(rot13Transform(rot13Transform("ZenoDeck")), "ZenoDeck");
  assert.equal(textToMorse("SOS"), "... --- ...");
  assert.equal(textToNato("AZ"), "Alfa Zulu");
  assert.equal(textToBraille("abc"), "⠁⠃⠉");

  // 7. Markdown TOC, HTML->MD & Mail merge
  const toc = markdownGenerateToc("# Intro\n## Setup Guide\n### Step One");
  assert.equal(toc, "- [Intro](#intro)\n  - [Setup Guide](#setup-guide)\n    - [Step One](#step-one)");

  const md = htmlToMarkdownBasic("<h1>Title</h1><p>Hello <strong>World</strong></p>");
  assert.ok(md.includes("# Title") && md.includes("**World**"));

  const merged = runMailMergeTemplate("Hi {{name}}, plan={{plan}}", [
    { name: "Alice", plan: "Pro" },
    { name: "Bob", plan: "Free" },
  ]);
  assert.deepEqual(merged, ["Hi Alice, plan=Pro", "Hi Bob, plan=Free"]);

  console.log("✅ PASSED: All Wave 3 Design, Color, SVG, Text & Markdown assertions passed!");
}

runWave3Tests().catch((err) => {
  console.error("❌ FAILED Wave 3 tests:", err);
  process.exit(1);
});
