declare module "utif" {
  export interface UtifIfd {
    width: number;
    height: number;
    [key: string]: unknown;
  }

  export function decode(buffer: ArrayBuffer | Uint8Array): UtifIfd[];
  export function decodeImage(buffer: ArrayBuffer | Uint8Array, ifd: UtifIfd): void;
  export function toRGBA8(ifd: UtifIfd): Uint8Array;
  export function encodeImage(
    rgba: Uint8Array | Uint8ClampedArray,
    w: number,
    h: number,
    metadata?: Record<string, unknown>,
  ): ArrayBuffer;
}

declare module "piexifjs" {
  export interface ExifData {
    "0th"?: Record<number | string, unknown>;
    Exif?: Record<number | string, unknown>;
    GPS?: Record<number | string, unknown>;
    Interop?: Record<number | string, unknown>;
    "1st"?: Record<number | string, unknown>;
    thumbnail?: string | null;
  }

  export const TagValues: Record<string, Record<string, number>>;
  export function load(jpegDataUrlOrBinary: string): ExifData;
  export function dump(exifObj: ExifData): string;
  export function insert(exifBytes: string, jpegDataUrlOrBinary: string): string;
  export function remove(jpegDataUrlOrBinary: string): string;
}

declare module "jsbarcode" {
  interface JsBarcodeOptions {
    format?: string;
    width?: number;
    height?: number;
    displayValue?: boolean;
    background?: string;
    lineColor?: string;
    margin?: number;
  }

  export default function JsBarcode(
    element: Element | string,
    data: string,
    options?: JsBarcodeOptions,
  ): void;
}
