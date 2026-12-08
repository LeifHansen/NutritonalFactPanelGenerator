import { handle, HttpError, limitRequests, requireAuth } from "@/lib/server/http";
import { canEdit } from "@/lib/server/repo";
import { parseDelimitedText, type SheetGrid } from "@/lib/imports/batchSheet";
import { PdfReadError, readPdf } from "@/lib/imports/pdf";
import { readPdfWithAi } from "@/lib/imports/pdfAi";
import { MAX_UPLOAD_BYTES, TOO_LARGE_MESSAGE, validateUpload } from "@/lib/imports/upload";
import { readXlsx } from "@/lib/imports/xlsx";
import { AiConfigError, AiRequestError, aiReaderStatus } from "@/services/ai/gemini";

export const runtime = "nodejs";
/** Reading a long scan with the AI service can take a couple of minutes. */
export const maxDuration = 180;

const PDF_ERROR_CODES = { password: "PDF_PASSWORD", damaged: "PDF_DAMAGED", "no-text": "PDF_NO_TEXT" } as const;

/** GET → { ok, ai: { available, provider } }: whether this server can offer AI reading of PDFs. */
export const GET = handle(async () => {
  const { ctx } = await requireAuth();
  const status = aiReaderStatus();
  // Read-only roles cannot use an import, so they are not offered a reading that uses the key's quota.
  return Response.json({ ok: true, ai: { ...status, available: status.available && canEdit(ctx.role) } });
});

/**
 * POST multipart/form-data with `file` → { ok, sheets: SheetGrid[], notices: string[], reader }.
 * A PDF comes back as one sheet per page. Nothing is stored.
 *
 * With `reader=ai` a PDF is sent to the AI service instead of the built-in reader. The browser only
 * sends that after the user has been told where the file goes and has asked for it.
 */
export const POST = handle(async (req: Request) => {
  const { ctx } = await requireAuth();
  limitRequests(req, "import", 30, 60_000, "Too many uploads. Try again in a minute.");
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_UPLOAD_BYTES + 64 * 1024) throw new HttpError(413, "TOO_LARGE", TOO_LARGE_MESSAGE);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new HttpError(400, "BAD_REQUEST", "Expected a file upload.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "NO_FILE", "Choose a file to upload.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = validateUpload(file.name, bytes);
  if ("error" in check) throw new HttpError(400, "INVALID_FILE", check.error);
  const useAi = form.get("reader") === "ai";
  if (useAi) {
    if (!canEdit(ctx.role)) throw new HttpError(403, "FORBIDDEN", "Your role can view but not change this workspace.");
    if (check.kind !== "pdf") throw new HttpError(400, "AI_PDF_ONLY", "AI reading is for PDF files only.");
    if (!aiReaderStatus().available) throw new HttpError(503, "AI_NOT_CONFIGURED", "AI reading is not set up on this server.");
    limitRequests(req, "import-ai", 6, 60_000, "Too many AI readings. Try again in a minute.");
  }
  let sheets: SheetGrid[];
  let notices: string[] = [];
  try {
    if (useAi) ({ sheets, notices } = await readPdfWithAi(bytes));
    else if (check.kind === "pdf") ({ sheets, notices } = await readPdf(bytes));
    else if (check.kind === "xlsx") sheets = await readXlsx(bytes.buffer as ArrayBuffer);
    else sheets = [{ ...parseDelimitedText(new TextDecoder().decode(bytes)), name: file.name }];
  } catch (e) {
    if (e instanceof PdfReadError) throw new HttpError(400, PDF_ERROR_CODES[e.kind], e.message);
    if (e instanceof AiConfigError) throw new HttpError(503, "AI_NOT_CONFIGURED", "AI reading is not set up on this server.");
    if (e instanceof AiRequestError) {
      // The key and model are the server owner's to fix, so the log gets the detail.
      if (e.reason === "auth" || e.reason === "model") console.error(`AI reading failed (${e.reason}, HTTP ${e.status}): ${e.message}`);
      if (e.reason === "quota") throw new HttpError(429, "AI_BUSY", e.message);
      throw new HttpError(502, e.reason === "auth" || e.reason === "model" ? "AI_MISCONFIGURED" : "AI_FAILED", e.message);
    }
    throw new HttpError(400, "UNREADABLE", "The file could not be read. Check that it is a valid .xlsx, .csv or .pdf file.");
  }
  if (!sheets.length) throw new HttpError(400, "EMPTY", "The workbook has no sheets.");
  return Response.json({ ok: true, fileName: file.name, sheets, notices, reader: useAi ? "ai" : "built-in" });
});
