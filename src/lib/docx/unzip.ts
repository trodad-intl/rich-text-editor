/**
 * A .docx opened synchronously, for the headless entry.
 *
 * The editor opens a .docx with JSZip, whose async API schedules its work with
 * `setImmediate` (or a polyfill of it built from `setTimeout`,
 * `postMessage` or `process.nextTick`). An embedded engine may have none of
 * those, so the headless entry unzips with fflate's synchronous reader and
 * hands the parts to the SAME reader (`readDocxPackage`). The parts are
 * decoded the way JSZip decodes them — UTF-8 with any byte-order mark kept,
 * standard padded base64 — so the reader sees identical strings either way.
 *
 * No `TextDecoder`, `atob`/`btoa` or `Buffer`: none is guaranteed outside a
 * browser or Node.
 */
import { unzipSync } from "fflate";
import type { DocxPackage } from "./read-docx";

export function unzipDocx(data: ArrayBuffer | Uint8Array): DocxPackage {
  // `isView`, not `instanceof`: bytes from another realm (a worker, a test
  // environment's own globals) are still bytes.
  const bytes = ArrayBuffer.isView(data)
    ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    : new Uint8Array(data);
  const files = unzipSync(bytes);
  const part = (path: string) => (Object.prototype.hasOwnProperty.call(files, path) ? files[path] : null);
  return {
    text: (path) => {
      const file = part(path);
      return file ? utf8Decode(file) : null;
    },
    base64: (path) => {
      const file = part(path);
      return file ? base64Encode(file) : null;
    },
  };
}

/** UTF-8 to a string, malformed sequences as U+FFFD, a leading BOM kept. */
export function utf8Decode(bytes: Uint8Array): string {
  const chunks: string[] = [];
  let codes: number[] = [];
  const flush = () => {
    chunks.push(String.fromCharCode.apply(null, codes));
    codes = [];
  };

  for (let i = 0; i < bytes.length; ) {
    const b0 = bytes[i];
    let cp = 0xfffd;
    let need = 0;
    if (b0 < 0x80) {
      cp = b0;
    } else if (b0 >= 0xc2 && b0 <= 0xdf) {
      need = 1;
      cp = b0 & 0x1f;
    } else if (b0 >= 0xe0 && b0 <= 0xef) {
      need = 2;
      cp = b0 & 0x0f;
    } else if (b0 >= 0xf0 && b0 <= 0xf4) {
      need = 3;
      cp = b0 & 0x07;
    }

    let ok = need > 0 || b0 < 0x80;
    for (let k = 1; ok && k <= need; k++) {
      const b = bytes[i + k];
      if (b === undefined || (b & 0xc0) !== 0x80) ok = false;
      else cp = (cp << 6) | (b & 0x3f);
    }
    // Overlong forms, surrogates and anything past U+10FFFF are not text.
    if (ok && ((need === 2 && (cp < 0x800 || (cp >= 0xd800 && cp <= 0xdfff))) || (need === 3 && (cp < 0x10000 || cp > 0x10ffff)))) {
      ok = false;
    }

    if (!ok) {
      codes.push(0xfffd);
      i += 1;
    } else {
      if (cp > 0xffff) {
        cp -= 0x10000;
        codes.push(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      } else {
        codes.push(cp);
      }
      i += need + 1;
    }
    if (codes.length >= 8192) flush();
  }
  flush();
  return chunks.join("");
}

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Bytes to standard, padded base64. */
export function base64Encode(bytes: Uint8Array): string {
  const out: string[] = [];
  let line = "";
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    line += BASE64[n >> 18] + BASE64[(n >> 12) & 63] + BASE64[(n >> 6) & 63] + BASE64[n & 63];
    if (line.length >= 8192) {
      out.push(line);
      line = "";
    }
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i] << 16;
    line += BASE64[n >> 18] + BASE64[(n >> 12) & 63] + "==";
  } else if (rest === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    line += BASE64[n >> 18] + BASE64[(n >> 12) & 63] + BASE64[(n >> 6) & 63] + "=";
  }
  out.push(line);
  return out.join("");
}
