"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Lock,
  Hash,
  Key,
  ShieldCheck,
  KeyRound,
  Radar,
  Copy,
  Eye,
  EyeOff,
} from "lucide-react";
import { StudioFrame } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { DropZone } from "@/components/media/drop-zone";
import { OutputCard } from "@/components/media/output-card";
import { ParamPanel, ParamSelect, ParamSlider, ParamToggle } from "@/components/audio/param-controls";
import { useStudioMode, makeJobOutput, reportStudioTelemetry } from "@/hooks/useStudioMode";
import type { JobOutput } from "@/hooks/use-media-job";
import { setClipboardText } from "@/lib/clipboard";
import {
  analyzePasswordEntropy,
  computeMultiHashes,
  decodeJwtParts,
  decryptBytesAesGcm,
  detectHomoglyphAndUrlRisk,
  encryptBytesAesGcm,
  generateAsymmetricKeyPairPem,
  generateStrongPassword,
  generateTotpCode,
  hashBcryptSync,
  identifyHashFormat,
  isValidLuhnNumber,
  redactSensitivePii,
  signJwtHs256,
} from "@/lib/security/security-crypto-engine";

type SecurityMode = "encrypt" | "hash" | "keys" | "jwt" | "passwords" | "audit";
const VALID_MODES: readonly SecurityMode[] = ["encrypt", "hash", "keys", "jwt", "passwords", "audit"];

const MODE_OPTIONS: StudioModeOption<SecurityMode>[] = [
  { id: "encrypt", label: "AES-GCM File & Text", icon: Lock, description: "WebCrypto AES-256-GCM + PBKDF2-SHA256 authenticated encryption for files or text." },
  { id: "hash", label: "Hashes, HMAC & Bcrypt", icon: Hash, description: "MD5, SHA-1/256/SHA3, BLAKE2b, BLAKE3, HMAC-SHA256, Bcrypt & Hash ID classifier." },
  { id: "keys", label: "KeyPairs & TOTP 2FA", icon: Key, description: "Generate ECDSA-P256 / RSA-2048 PEM keypairs, SHA-256 fingerprints & live 6-digit TOTP codes." },
  { id: "jwt", label: "JWT Decode & HS256 Sign", icon: ShieldCheck, description: "Inspect JWT headers/claims/expiry offline and sign local HS256 test tokens." },
  { id: "passwords", label: "Password & Entropy Lab", icon: KeyRound, description: "CSPRNG strong password/PIN generator with Shannon bit-entropy gauge." },
  { id: "audit", label: "URL, PII Redact & Luhn", icon: Radar, description: "Detect IDN homoglyphs/suspicious links, redact sensitive PII, CSP helper & Luhn check." },
];

export function SecurityCryptoVault() {
  const [mode, setMode] = useStudioMode<SecurityMode>(VALID_MODES, "encrypt");
  const [file, setFile] = useState<File | null>(null);
  const [inputText, setInputText] = useState("Confidential client-side payload.");
  const [secretPass, setSecretPass] = useState("zenodeck-strong-passphrase");
  const [showPass, setShowPass] = useState(false);
  const [resultText, setResultText] = useState("");
  const [output, setOutput] = useState<JobOutput | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Mode specifics
  const [encAction, setEncAction] = useState<"encrypt" | "decrypt">("encrypt");
  const [keyAlg, setKeyAlg] = useState<"ECDSA-P256" | "RSA-2048">("ECDSA-P256");
  const [totpSecret, setTotpSecret] = useState("JBSWY3DPEHPK3PXP");
  const [jwtInput, setJwtInput] = useState(() =>
    signJwtHs256({ sub: "zenodeck-user", role: "admin", iat: Math.floor(Date.now() / 1000) }, "dev-secret"),
  );
  const [pwLen, setPwLen] = useState(20);
  const [pwSymbols, setPwSymbols] = useState(true);

  const clearOutput = useCallback(() => {
    setOutput((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (output?.url) URL.revokeObjectURL(output.url);
    };
  }, [output]);

  const handleRun = async () => {
    setBusy(true);
    setError(null);
    clearOutput();
    const t0 = performance.now();

    try {
      if (mode === "encrypt") {
        if (!secretPass) throw new Error("Passphrase required for PBKDF2-AES-256-GCM.");
        if (file) {
          const bytes = new Uint8Array(await file.arrayBuffer());
          if (encAction === "encrypt") {
            const cipher = await encryptBytesAesGcm(bytes, secretPass);
            setOutput(makeJobOutput(`${file.name}.zdenc`, cipher, "application/octet-stream"));
            setResultText(`Encrypted ${file.name} (${cipher.byteLength} bytes) via AES-256-GCM.`);
          } else {
            const plain = await decryptBytesAesGcm(bytes, secretPass);
            const cleanName = file.name.replace(/\.zdenc$/i, "") || "decrypted.bin";
            setOutput(makeJobOutput(cleanName, plain, "application/octet-stream"));
            setResultText(`Verified AEAD tag & decrypted ${cleanName} cleanly.`);
          }
        } else {
          if (encAction === "encrypt") {
            const cipher = await encryptBytesAesGcm(new TextEncoder().encode(inputText), secretPass);
            let bin = "";
            for (const b of cipher) bin += String.fromCharCode(b);
            setResultText(btoa(bin));
          } else {
            const bin = atob(inputText.trim());
            const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
            const plain = await decryptBytesAesGcm(bytes, secretPass);
            setResultText(new TextDecoder().decode(plain));
          }
        }
      } else if (mode === "hash") {
        const bytes = file ? new Uint8Array(await file.arrayBuffer()) : new TextEncoder().encode(inputText);
        const h = computeMultiHashes(bytes, secretPass || undefined);
        const bcryptVal = file ? "(Skipped for binary files)" : hashBcryptSync(inputText.slice(0, 72), 8);
        const guesses = identifyHashFormat(inputText);
        setResultText(
          [
            `MD5      : ${h.md5}`,
            `SHA-1    : ${h.sha1}`,
            `SHA-256  : ${h.sha256}`,
            `SHA3-256 : ${h.sha3_256}`,
            `BLAKE2b  : ${h.blake2b}`,
            `BLAKE3   : ${h.blake3}`,
            ...(h.hmacSha256 ? [`HMAC-256 : ${h.hmacSha256}`] : []),
            `Bcrypt   : ${bcryptVal}`,
            `Hash ID  : ${guesses.join(", ")}`,
          ].join("\n"),
        );
      } else if (mode === "keys") {
        const [kp, totp] = await Promise.all([
          generateAsymmetricKeyPairPem(keyAlg),
          Promise.resolve(generateTotpCode(totpSecret)),
        ]);
        const backupCodes = Array.from({ length: 6 }, () => generateStrongPassword(8, false)).join(" · ");
        setResultText(
          [
            `TOTP 2FA Token (${totp.remainingSeconds}s left): ${totp.token}`,
            `OTPAuth URI: ${totp.uri}`,
            `Backup Codes: ${backupCodes}`,
            `Key Fingerprint: ${kp.sha256Fingerprint}`,
            "",
            kp.publicPem,
            "",
            kp.privatePem,
          ].join("\n"),
        );
      } else if (mode === "jwt") {
        const decoded = decodeJwtParts(jwtInput);
        const signedSample = signJwtHs256({ ...decoded.payload, reSignedAt: Math.floor(Date.now() / 1000) }, secretPass || "secret");
        setResultText(
          [
            `Header:\n${JSON.stringify(decoded.header, null, 2)}`,
            `Payload:\n${JSON.stringify(decoded.payload, null, 2)}`,
            `Expired: ${decoded.expired} ${decoded.exp ? `(${decoded.exp})` : ""}`,
            "",
            `Re-Signed HS256 Test Token:\n${signedSample}`,
          ].join("\n"),
        );
      } else if (mode === "passwords") {
        const batch = Array.from({ length: 5 }, () => generateStrongPassword(pwLen, pwSymbols));
        const pin = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(6)), (b) => b % 10).join("");
        const ent = analyzePasswordEntropy(batch[0]);
        setResultText(
          [
            `Strength: ${ent.strength} (${ent.bits} bits of entropy)`,
            `6-Digit CSPRNG PIN: ${pin}`,
            "",
            "Generated Passwords:",
            ...batch,
          ].join("\n"),
        );
      } else {
        const risk = detectHomoglyphAndUrlRisk(inputText);
        const redacted = redactSensitivePii(inputText);
        const luhnOk = isValidLuhnNumber(inputText);
        const csp = "default-src 'self'; script-src 'self'; object-src 'none'; connect-src 'self'; frame-ancestors 'none';";
        setResultText(
          [
            `URL / Homoglyph Audit: ${risk.warnings.length ? risk.warnings.join(" ") : "No mixed-script/credential red flags detected"}`,
            `Luhn Checksum Match: ${luhnOk ? "VALID CARD MOD-10" : "N/A / Not a valid Luhn number"}`,
            "",
            `PII Redacted Text:\n${redacted}`,
            "",
            `Recommended Strict CSP Header:\nContent-Security-Policy: ${csp}`,
          ].join("\n"),
        );
      }

      reportStudioTelemetry({
        toolId: "security-crypto-vault",
        mode,
        status: "done",
        durationMs: Math.round(performance.now() - t0),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Crypto operation failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <StudioFrame
      archetype="compact-deck"
      modes={MODE_OPTIONS}
      activeMode={mode}
      onChangeMode={(m) => {
        setMode(m);
        setError(null);
      }}
      engineLabel="WebCrypto AES-256-GCM + @noble/hashes + OTPAuth (Zero Upload)"
      error={error}
      onDismissError={() => setError(null)}
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-4">
          {(mode === "encrypt" || mode === "hash") && (
            <DropZone
              accept="*/*"
              file={file}
              onFile={setFile}
              onClear={() => setFile(null)}
              label={mode === "encrypt" ? "Optional: Drop Binary File for .zdenc AEAD Encryption" : "Optional: Drop File for Full Multi-Hash Checksums"}
            />
          )}

          {mode === "jwt" ? (
            <textarea
              value={jwtInput}
              onChange={(e) => setJwtInput(e.target.value)}
              rows={5}
              className="w-full rounded-tactile border border-border/70 bg-background/70 p-3.5 font-mono text-base sm:text-xs"
            />
          ) : mode !== "keys" && mode !== "passwords" ? (
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              rows={5}
              placeholder="Enter text, Base64 ciphertext, URL, email headers, or sensitive text to audit..."
              className="w-full rounded-tactile border border-border/70 bg-background/70 p-3.5 font-mono text-base sm:text-xs"
            />
          ) : null}

          {resultText && (
            <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold uppercase text-neon">Cryptographic Output</span>
                <button
                  type="button"
                  onClick={() => void setClipboardText(resultText)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-border/70 px-2.5 font-mono text-[10px]"
                >
                  <Copy className="size-3" /> Copy
                </button>
              </div>
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-background/80 p-3 font-mono text-xs text-foreground">
                {resultText}
              </pre>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-4">
          <ParamPanel title="Security Parameters">
            {mode === "encrypt" && (
              <ParamSelect
                label="Cipher Operation"
                value={encAction}
                onChange={(v) => setEncAction(v as "encrypt" | "decrypt")}
                options={[
                  { value: "encrypt", label: "Encrypt (PBKDF2 -> AES-256-GCM)" },
                  { value: "decrypt", label: "Decrypt Verified Payload" },
                ]}
              />
            )}

            {(mode === "encrypt" || mode === "hash" || mode === "jwt") && (
              <div className="relative">
                <input
                  type={showPass ? "text" : "password"}
                  value={secretPass}
                  onChange={(e) => setSecretPass(e.target.value)}
                  placeholder="Passphrase / HMAC Secret"
                  className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 pl-3 pr-11 font-mono text-base sm:text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label="Toggle secret visibility"
                  className="absolute right-2 top-1/2 -translate-y-1/2 grid size-8 place-items-center text-muted-foreground hover:text-foreground"
                >
                  {showPass ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            )}

            {mode === "keys" && (
              <>
                <ParamSelect
                  label="Asymmetric KeyPair Algorithm"
                  value={keyAlg}
                  onChange={(v) => setKeyAlg(v as typeof keyAlg)}
                  options={[
                    { value: "ECDSA-P256", label: "ECDSA P-256 (SPKI/PKCS8 PEM)" },
                    { value: "RSA-2048", label: "RSA-OAEP 2048-bit (PEM)" },
                  ]}
                />
                <input
                  type="text"
                  value={totpSecret}
                  onChange={(e) => setTotpSecret(e.target.value)}
                  placeholder="Base32 TOTP Secret"
                  className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs"
                />
              </>
            )}

            {mode === "passwords" && (
              <>
                <ParamSlider label="Password Length" value={pwLen} min={8} max={64} onChange={setPwLen} />
                <ParamToggle label="Include Special Symbols" checked={pwSymbols} onChange={setPwSymbols} />
              </>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRun()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-tactile bg-gradient-to-r from-primary to-plasma px-5 font-display text-xs font-bold uppercase tracking-[0.16em] text-white shadow-tactile disabled:opacity-45 cursor-pointer"
            >
              {busy ? "Computing..." : `Run ${MODE_OPTIONS.find((m) => m.id === mode)?.label}`}
            </button>
          </ParamPanel>

          {output && <OutputCard output={output} badge="ENCRYPTED" onClear={clearOutput} />}
        </div>
      </div>
    </StudioFrame>
  );
}
