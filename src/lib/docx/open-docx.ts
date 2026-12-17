/**
 * A .docx file, opened with JSZip and read as an office clipboard. The editor's
 * Word import uses this; see lib/docx/read-docx.ts for the reader itself.
 *
 * Kept apart from the reader so the headless entry, which opens the zip with
 * fflate (lib/docx/unzip.ts), does not pull JSZip into its bundle.
 */
import { readDocxPackage, type DocxClipboard } from "./read-docx";

export async function readDocxAsClipboard(data: ArrayBuffer | Uint8Array): Promise<DocxClipboard> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(data);
  return readDocxPackage({
    text: (path) => zip.file(path)?.async("string") ?? null,
    base64: (path) => zip.file(path)?.async("base64") ?? null,
  });
}
