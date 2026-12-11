"use client";

/**
 * ZenoDeck On-Demand Asset & WASM Pack Loader
 * ===========================================
 * Keeps Android Capacitor APK bundles (<25 MB) lean by downloading large optional
 * assets (OCR language packs, specialized PDF/decoder WASM) on first demand and
 * persisting them in IndexedDB/OPFS across sessions.
 */

const PACK_DB_NAME = "zenodeck_pack_cache_v1";
const PACK_STORE_NAME = "binary_packs";

export interface PackLoadProgress {
  received: number;
  total: number;
  percent: number;
  source: string;
}

function openPackDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(PACK_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PACK_STORE_NAME)) {
        db.createObjectStore(PACK_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Failed to open pack cache"));
  });
}

export async function getCachedBinaryPack(key: string): Promise<ArrayBuffer | null> {
  if (typeof indexedDB === "undefined") return null;
  try {
    const db = await openPackDb();
    return await new Promise<ArrayBuffer | null>((resolve) => {
      const tx = db.transaction(PACK_STORE_NAME, "readonly");
      const req = tx.objectStore(PACK_STORE_NAME).get(key);
      req.onsuccess = () => {
        db.close();
        resolve(req.result instanceof ArrayBuffer ? req.result : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function setCachedBinaryPack(key: string, buffer: ArrayBuffer): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    const db = await openPackDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(PACK_STORE_NAME, "readwrite");
      tx.objectStore(PACK_STORE_NAME).put(buffer, key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Non-fatal quota issue
  }
}

export async function fetchCachedPackFromMirrors(
  packKey: string,
  urls: string[],
  options?: {
    expectWasmMagic?: boolean;
    onProgress?: (p: PackLoadProgress) => void;
  },
): Promise<{ buffer: ArrayBuffer; cached: boolean; source: string }> {
  const existing = await getCachedBinaryPack(packKey);
  if (existing && existing.byteLength > 0) {
    return { buffer: existing, cached: true, source: "idb-cache" };
  }

  let lastErr: unknown = null;
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status} loading pack ${url}`);
      }
      const totalHeader = Number(res.headers.get("content-length") || 0);
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let received = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.byteLength;
          options?.onProgress?.({
            received,
            total: totalHeader || received,
            percent: totalHeader > 0 ? Math.min(100, Math.round((received / totalHeader) * 100)) : 0,
            source: url,
          });
        }
      }

      const merged = new Uint8Array(received);
      let offset = 0;
      for (const c of chunks) {
        merged.set(c, offset);
        offset += c.byteLength;
      }

      if (options?.expectWasmMagic && merged.byteLength >= 4) {
        const valid =
          merged[0] === 0x00 && merged[1] === 0x61 && merged[2] === 0x73 && merged[3] === 0x6d;
        if (!valid) {
          throw new Error(`Invalid WASM magic header from ${url}`);
        }
      }

      await setCachedBinaryPack(packKey, merged.buffer);
      return { buffer: merged.buffer, cached: false, source: url };
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error(`All mirrors failed for pack ${packKey}`);
}
