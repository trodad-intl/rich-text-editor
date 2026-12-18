/**
 * What an embedded engine runs: linkedom for the DOM and the headless entry,
 * bundled together. tests/unit/headless-bundle.test.ts bundles this and runs it
 * in QuickJS, calling the two functions it leaves on `globalThis`.
 *
 * QuickJS has no WHATWG `URL`, which Plate's link handling parses every href
 * with; core-js's polyfill stands in for it, as it would in such a host.
 */
import URL from "core-js-pure/web/url.js";
import { parseHTML } from "linkedom";
import { docxToValue, htmlToValue, setDOM, type DOMLike } from "../../../src/headless";

const scope = globalThis as Record<string, unknown>;
scope.URL ??= URL;

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function fromBase64(text: string): Uint8Array {
  const clean = text.replace(/[^A-Za-z0-9+/]/g, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let length = 0;
  let buffer = 0;
  let bits = 0;
  for (const char of clean) {
    buffer = (buffer << 6) | BASE64.indexOf(char);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[length++] = (buffer >> bits) & 255;
    }
  }
  return out.subarray(0, length);
}

setDOM(parseHTML("<!DOCTYPE html><html><head></head><body></body></html>") as unknown as DOMLike);

scope.convertHtml = (html: string) => JSON.stringify(htmlToValue(html));
scope.convertDocx = (base64: string) => docxToValue(fromBase64(base64)).then((value) => JSON.stringify(value));
