"use client";

import { useState } from "react";
import {
  Binary,
  Link2,
  Languages,
  KeyRound,
  Copy,
  RefreshCw,
} from "lucide-react";
import { StudioFrame } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { ParamPanel } from "@/components/audio/param-controls";
import { useStudioMode } from "@/hooks/useStudioMode";
import { setClipboardText } from "@/lib/clipboard";
import {
  chmodToSymbolic,
  decodeBase32,
  decodeBase64Utf8,
  encodeBase32,
  encodeBase58,
  encodeBase64Utf8,
  generateNanoId,
  hexToTextUtf8,
  textToRadix,
} from "@/lib/dev/dev-tools-engine";

type CodecMode = "base" | "web" | "unicode" | "ids";
const VALID_MODES: readonly CodecMode[] = ["base", "web", "unicode", "ids"];

const MODE_OPTIONS: StudioModeOption<CodecMode>[] = [
  { id: "base", label: "Base64 / 32 / 58 / Hex", icon: Binary, description: "UTF-8 safe Base64, RFC-4648 Base32, Base58, Hex, Binary, Octal & ASCII codes." },
  { id: "web", label: "URL, Punycode & Entities", icon: Link2, description: "Percent-encoding, Punycode IDN domain transform, HTML Entities & string escaping." },
  { id: "unicode", label: "Unicode Code Points", icon: Languages, description: "Inspect U+XXXX scalars, UTF-8 bytes, NFC/NFKD normalization & code-point escapes." },
  { id: "ids", label: "UUID, NanoID & chmod", icon: KeyRound, description: "Generate cryptographic UUIDv4 / NanoID batches and compute Unix chmod bits." },
];

export function DevCodecEncodingLab() {
  const [mode, setMode] = useStudioMode<CodecMode>(VALID_MODES, "base");
  const [input, setInput] = useState("ZenoDeck 🚀 2026");
  const [chmodOctal, setChmodOctal] = useState("0755");
  const [idsNonce, setIdsNonce] = useState(0);

  const encBytes = new TextEncoder().encode(input);
  let cards: { title: string; value: string }[] = [];

  if (mode === "base") {
    let decodedB64 = "—";
    try {
      decodedB64 = input.trim() ? decodeBase64Utf8(input) : "—";
    } catch {
      decodedB64 = "(Not valid Base64 input)";
    }
    let decodedB32 = "—";
    try {
      decodedB32 = input.trim() ? new TextDecoder().decode(decodeBase32(input)) : "—";
    } catch {
      decodedB32 = "(Not valid Base32)";
    }
    let decodedHex = "—";
    try {
      decodedHex = input.trim() ? hexToTextUtf8(input) : "—";
    } catch {
      decodedHex = "(Not valid Hex pairs)";
    }
    cards = [
      { title: "Base64 (Encode)", value: encodeBase64Utf8(input) },
      { title: "Base64 (Decode input)", value: decodedB64 },
      { title: "Base32 (Encode)", value: encodeBase32(encBytes) },
      { title: "Base32 (Decode input)", value: decodedB32 },
      { title: "Base58 (Bitcoin Alphabet)", value: encodeBase58(encBytes) },
      { title: "Hexadecimal Bytes", value: textToRadix(input, 16) },
      { title: "Hex -> UTF-8 (Decode input)", value: decodedHex },
      { title: "Binary (8-bit bytes)", value: textToRadix(input, 2) },
      { title: "Octal & Decimal ASCII", value: `Oct: ${textToRadix(input, 8)}\nDec: ${textToRadix(input, 10)}` },
    ];
  } else if (mode === "web") {
    let decodedUrl = input;
    try {
      decodedUrl = decodeURIComponent(input);
    } catch {}
    let punyHost = "";
    try {
      punyHost = new URL(input.includes("://") ? input : `https://${input.trim()}`).hostname;
    } catch {
      punyHost = "(Invalid domain/URL)";
    }
    const htmlEsc = input
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
    cards = [
      { title: "URL Encode (encodeURIComponent)", value: encodeURIComponent(input) },
      { title: "URL Decode", value: decodedUrl },
      { title: "Punycode ASCII Hostname", value: punyHost },
      { title: "HTML Entities Encode", value: htmlEsc },
      { title: "JSON String Escape", value: JSON.stringify(input) },
    ];
  } else if (mode === "unicode") {
    const codePoints = Array.from(input).map((ch) => {
      const cp = ch.codePointAt(0) ?? 0;
      return `${ch} -> U+${cp.toString(16).toUpperCase().padStart(4, "0")} (${cp})`;
    });
    const escapes = Array.from(input)
      .map((ch) => {
        const cp = ch.codePointAt(0) ?? 0;
        return cp > 0xffff ? `\\u{${cp.toString(16)}}` : `\\u${cp.toString(16).padStart(4, "0")}`;
      })
      .join("");
    cards = [
      { title: "Unicode Scalars", value: codePoints.join("\n") },
      { title: "JS Unicode Escape Sequence", value: escapes },
      { title: "NFC Normalized", value: input.normalize("NFC") },
      { title: "NFKD Compatibility Decomposed", value: input.normalize("NFKD") },
    ];
  } else {
    void idsNonce;
    const uuids = Array.from({ length: 5 }, () => globalThis.crypto.randomUUID()).join("\n");
    const nanoIds = Array.from({ length: 5 }, () => generateNanoId(21)).join("\n");
    const chmod = chmodToSymbolic(chmodOctal);
    cards = [
      { title: "Cryptographic UUID v4 Batch", value: uuids },
      { title: "NanoID (21-char CSPRNG)", value: nanoIds },
      { title: `Unix chmod (${chmod.octal})`, value: `Symbolic: ${chmod.symbolic}\nCommand: chmod ${chmod.octal} <target>` },
    ];
  }

  return (
    <StudioFrame
      archetype="compact-deck"
      modes={MODE_OPTIONS}
      activeMode={mode}
      onChangeMode={setMode}
      engineLabel="Instant UTF-8 Encoders, Unicode & CSPRNG IDs"
    >
      <div className="space-y-4">
        <ParamPanel title={mode === "ids" ? "Generator Options" : "Live Source Input"}>
          {mode === "ids" ? (
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={chmodOctal}
                onChange={(e) => setChmodOctal(e.target.value)}
                placeholder="Octal e.g. 0755"
                className="min-h-[44px] w-40 rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs"
              />
              <button
                type="button"
                onClick={() => setIdsNonce((n) => n + 1)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-primary to-plasma px-5 font-display text-xs font-bold uppercase text-white cursor-pointer"
              >
                <RefreshCw className="size-4" /> Regenerate UUIDs & NanoIDs
              </button>
            </div>
          ) : (
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              rows={3}
              className="w-full rounded-xl border border-border/70 bg-background/70 p-3 font-mono text-base sm:text-xs text-foreground"
            />
          )}
        </ParamPanel>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {cards.map((card) => (
            <div
              key={card.title}
              className="panel-hud flex flex-col justify-between gap-2 rounded-tactile border border-border/60 bg-card/50 p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-neon">
                  {card.title}
                </span>
                <button
                  type="button"
                  onClick={() => void setClipboardText(card.value)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-border/70 px-2.5 font-mono text-[10px] text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <Copy className="size-3" /> Copy
                </button>
              </div>
              <pre className="max-h-36 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-background/75 p-2.5 font-mono text-xs text-foreground">
                {card.value}
              </pre>
            </div>
          ))}
        </div>
      </div>
    </StudioFrame>
  );
}
