/**
 * Upload limits and file-type checks for batch sheets. No imports, so the browser can use the same
 * limit and wording as the server without pulling the parsers into the client bundle.
 */

/** Kept under the 4.5 MB request limit of the hosting platform, with room for the form wrapper. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const TOO_LARGE_MESSAGE = "File is larger than 4 MB.";
export const ACCEPTED_EXTENSIONS = ".xlsx,.csv,.tsv,.txt,.pdf";

export type UploadKind = "xlsx" | "csv" | "pdf";

const hasMarker = (bytes: Uint8Array, marker: string, within: number) => String.fromCharCode(...bytes.subarray(0, within)).includes(marker);

/** Validates an upload by size, extension and file signature before parsing. */
export function validateUpload(name: string, bytes: Uint8Array): { kind: UploadKind } | { error: string } {
  if (bytes.byteLength > MAX_UPLOAD_BYTES) return { error: TOO_LARGE_MESSAGE };
  const lower = name.toLowerCase();
  if (lower.endsWith(".xlsm") || lower.endsWith(".xls")) return { error: "Only .xlsx, .csv and .pdf files are supported. Save macro-enabled or legacy workbooks as .xlsx first." };
  if (lower.endsWith(".xlsx")) {
    const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
    return isZip ? { kind: "xlsx" } : { error: "This .xlsx file is not a valid workbook." };
  }
  if (lower.endsWith(".pdf")) {
    // The marker may be preceded by a few stray bytes, so look in the first kilobyte.
    return hasMarker(bytes, "%PDF-", 1024) ? { kind: "pdf" } : { error: "This .pdf file is not a valid PDF." };
  }
  if (lower.endsWith(".csv") || lower.endsWith(".txt") || lower.endsWith(".tsv")) {
    if (bytes.subarray(0, 4096).some((b) => b === 0)) return { error: "This CSV file contains binary data." };
    return { kind: "csv" };
  }
  return { error: "Unsupported file type. Upload .xlsx, .csv or .pdf." };
}
