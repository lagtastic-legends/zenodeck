/**
 * Wave 2 Security, WebCrypto AEAD, Hashing, JWT, TOTP & Audit Engine
 * ==================================================================
 * Pure TypeScript + crypto.subtle + @noble/hashes + bcryptjs + otpauth.
 */

import { sha256 } from "@noble/hashes/sha2.js";
import { sha3_256 } from "@noble/hashes/sha3.js";
import { blake2b } from "@noble/hashes/blake2.js";
import { blake3 } from "@noble/hashes/blake3.js";
import { md5, sha1 } from "@noble/hashes/legacy.js";
import { hmac } from "@noble/hashes/hmac.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import bcrypt from "bcryptjs";
import * as OTPAuth from "otpauth";

const MAGIC = new TextEncoder().encode("ZDENC1");

export async function encryptBytesAesGcm(
  plainBytes: Uint8Array,
  password: string,
): Promise<Uint8Array> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    "raw",
    utf8ToBytes(password) as unknown as BufferSource,
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const aesKey = await globalThis.crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 100_000, hash: "SHA-256" },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );
  const cipherBuf = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    aesKey,
    plainBytes as unknown as BufferSource,
  );
  const cipher = new Uint8Array(cipherBuf);
  const out = new Uint8Array(MAGIC.length + salt.length + iv.length + cipher.length);
  out.set(MAGIC, 0);
  out.set(salt, MAGIC.length);
  out.set(iv, MAGIC.length + salt.length);
  out.set(cipher, MAGIC.length + salt.length + iv.length);
  return out;
}

export async function decryptBytesAesGcm(
  encrypted: Uint8Array,
  password: string,
): Promise<Uint8Array> {
  if (encrypted.length < MAGIC.length + 28) {
    throw new Error("Encrypted payload too short.");
  }
  for (let i = 0; i < MAGIC.length; i++) {
    if (encrypted[i] !== MAGIC[i]) throw new Error("Unrecognized ZenoDeck encrypted header.");
  }
  const salt = new Uint8Array(encrypted.subarray(MAGIC.length, MAGIC.length + 16));
  const iv = new Uint8Array(encrypted.subarray(MAGIC.length + 16, MAGIC.length + 28));
  const cipher = new Uint8Array(encrypted.subarray(MAGIC.length + 28));

  const keyMaterial = await globalThis.crypto.subtle.importKey(
    "raw",
    utf8ToBytes(password) as unknown as BufferSource,
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const aesKey = await globalThis.crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 100_000, hash: "SHA-256" },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"],
  );
  const plainBuf = await globalThis.crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    aesKey,
    cipher as unknown as BufferSource,
  );
  return new Uint8Array(plainBuf);
}

export function computeMultiHashes(bytes: Uint8Array, hmacSecret?: string) {
  return {
    md5: bytesToHex(md5(bytes)),
    sha1: bytesToHex(sha1(bytes)),
    sha256: bytesToHex(sha256(bytes)),
    sha3_256: bytesToHex(sha3_256(bytes)),
    blake2b: bytesToHex(blake2b(bytes)),
    blake3: bytesToHex(blake3(bytes)),
    hmacSha256: hmacSecret ? bytesToHex(hmac(sha256, utf8ToBytes(hmacSecret), bytes)) : undefined,
  };
}

export function hashBcryptSync(text: string, rounds = 10): string {
  const safeRounds = Math.min(12, Math.max(4, rounds));
  return bcrypt.hashSync(text, safeRounds);
}

export function identifyHashFormat(hashStr: string): string[] {
  const s = hashStr.trim();
  const candidates: string[] = [];
  if (/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(s)) candidates.push("Bcrypt ($2a/$2b/$2y)");
  if (/^\$argon2(id|i|d)\$/.test(s)) candidates.push("Argon2");
  if (/^[a-f0-9]{32}$/i.test(s)) candidates.push("MD5 (128-bit)");
  if (/^[a-f0-9]{40}$/i.test(s)) candidates.push("SHA-1 / RIPEMD-160 (160-bit)");
  if (/^[a-f0-9]{64}$/i.test(s)) candidates.push("SHA-256 / SHA3-256 / BLAKE3 (256-bit)");
  if (/^[a-f0-9]{128}$/i.test(s)) candidates.push("SHA-512 / BLAKE2b-512 (512-bit)");
  if (/^eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\./.test(s)) candidates.push("JSON Web Token (JWT)");
  return candidates.length ? candidates : ["Unknown / Custom Encoding"];
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64UrlText(b64Url: string): string {
  const padded = b64Url.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64Url.length + 3) % 4);
  const bin = atob(padded);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export function decodeJwtParts(token: string) {
  const parts = token.trim().split(".");
  if (parts.length < 2) throw new Error("Invalid JWT format (requires header.payload.signature).");
  const header = JSON.parse(fromBase64UrlText(parts[0])) as Record<string, unknown>;
  const payload = JSON.parse(fromBase64UrlText(parts[1])) as Record<string, unknown>;
  const exp = typeof payload.exp === "number" ? new Date(payload.exp * 1000).toISOString() : null;
  const expired = typeof payload.exp === "number" ? payload.exp * 1000 < Date.now() : false;
  return { header, payload, signature: parts[2] ?? "", exp, expired };
}

export function signJwtHs256(payloadObj: Record<string, unknown>, secret: string): string {
  const headerB64 = toBase64Url(utf8ToBytes(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payloadB64 = toBase64Url(utf8ToBytes(JSON.stringify(payloadObj)));
  const data = `${headerB64}.${payloadB64}`;
  const sig = hmac(sha256, utf8ToBytes(secret), utf8ToBytes(data));
  return `${data}.${toBase64Url(sig)}`;
}

export async function generateAsymmetricKeyPairPem(alg: "ECDSA-P256" | "RSA-2048") {
  const pair =
    alg === "ECDSA-P256"
      ? await globalThis.crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])
      : await globalThis.crypto.subtle.generateKey(
          { name: "RSA-OAEP", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
          true,
          ["encrypt", "decrypt"],
        );
  const spki = new Uint8Array(await globalThis.crypto.subtle.exportKey("spki", pair.publicKey));
  const pkcs8 = new Uint8Array(await globalThis.crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const toPem = (label: string, bytes: Uint8Array) => {
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    const lines = btoa(bin).match(/.{1,64}/g)?.join("\n") ?? "";
    return `-----BEGIN ${label}-----\n${lines}\n-----END ${label}-----`;
  };
  const fp = bytesToHex(sha256(spki));
  return {
    publicPem: toPem("PUBLIC KEY", spki),
    privatePem: toPem("PRIVATE KEY", pkcs8),
    sha256Fingerprint: `SHA256:${fp}`,
  };
}

export function generateTotpCode(secretBase32: string, label = "user@zenodeck", issuer = "ZenoDeck") {
  const cleanSecret = secretBase32.trim().replace(/\s+/g, "").toUpperCase();
  const totp = new OTPAuth.TOTP({
    issuer,
    label,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(cleanSecret),
  });
  return {
    token: totp.generate(),
    remainingSeconds: 30 - (Math.floor(Date.now() / 1000) % 30),
    uri: totp.toString(),
  };
}

export function generateStrongPassword(len = 20, useSymbols = true): string {
  const base = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const charset = useSymbols ? `${base}!@#$%^&*()-_=+[]{}?` : base;
  const bytes = new Uint32Array(len);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (n) => charset[n % charset.length]).join("");
}

export function analyzePasswordEntropy(password: string): {
  bits: number;
  strength: "Weak" | "Fair" | "Strong" | "Very Strong";
} {
  let pool = 0;
  if (/[a-z]/.test(password)) pool += 26;
  if (/[A-Z]/.test(password)) pool += 26;
  if (/[0-9]/.test(password)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(password)) pool += 32;
  const bits = Math.round(password.length * Math.log2(Math.max(1, pool)));
  const strength = bits < 40 ? "Weak" : bits < 65 ? "Fair" : bits < 90 ? "Strong" : "Very Strong";
  return { bits, strength };
}

export function isValidLuhnNumber(numStr: string): boolean {
  const digits = numStr.replace(/\D/g, "");
  if (digits.length < 12) return false;
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number.parseInt(digits[i], 10);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

export function detectHomoglyphAndUrlRisk(input: string): {
  warnings: string[];
  mixedScripts: boolean;
} {
  const warnings: string[] = [];
  const hasLatin = /[a-zA-Z]/.test(input);
  const hasCyrillicOrGreek = /[\u0400-\u04FF\u0370-\u03FF]/.test(input);
  if (hasLatin && hasCyrillicOrGreek) {
    warnings.push("Mixed Latin + Cyrillic/Greek characters detected (potential IDN homograph spoof).");
  }
  if (/xn--/i.test(input)) warnings.push("Contains Punycode internationalized label (xn--).");
  if (/^\s*https?:\/\/(\d{1,3}\.){3}\d{1,3}/i.test(input)) warnings.push("Raw IPv4 host instead of domain name.");
  if (/https?:\/\/[^\s/]+@/i.test(input)) warnings.push("Contains embedded `@` userinfo credential trap in URL.");
  return { warnings, mixedScripts: hasLatin && hasCyrillicOrGreek };
}

export function redactSensitivePii(text: string): string {
  return text
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[REDACTED_EMAIL]")
    .replace(/\b(?:\d[ -]*?){13,16}\b/g, "[REDACTED_CARD]")
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, "[REDACTED_SSN]")
    .replace(/\b(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g, "[REDACTED_PHONE]")
    .replace(/\b(?:AKIA|sk-|ghp_)[A-Za-z0-9_-]{12,}\b/g, "[REDACTED_SECRET]");
}
