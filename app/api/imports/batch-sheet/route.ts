import { handle, HttpError, limitRequests, requireAuth } from "@/lib/server/http";
import { parseDelimitedText, type SheetGrid } from "@/lib/imports/batchSheet";
import { PdfReadError, readPdf } from "@/lib/imports/pdf";
import { MAX_UPLOAD_BYTES, TOO_LARGE_MESSAGE, validateUpload } from "@/lib/imports/upload";
import { readXlsx } from "@/lib/imports/xlsx";

export const runtime = "nodejs";

/**
 * POST multipart/form-data with `file` → { ok, sheets: SheetGrid[], notices: string[] }.
 * A PDF comes back as one sheet per page. Nothing is stored.
 */
export const POST = handle(async (req: Request) => {
  await requireAuth();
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
  let sheets: SheetGrid[];
  let notices: string[] = [];
  try {
    if (check.kind === "pdf") ({ sheets, notices } = await readPdf(bytes));
    else if (check.kind === "xlsx") sheets = await readXlsx(bytes.buffer as ArrayBuffer);
    else sheets = [{ ...parseDelimitedText(new TextDecoder().decode(bytes)), name: file.name }];
  } catch (e) {
    if (e instanceof PdfReadError) throw new HttpError(400, "UNREADABLE_PDF", e.message);
    throw new HttpError(400, "UNREADABLE", "The file could not be read. Check that it is a valid .xlsx, .csv or .pdf file.");
  }
  if (!sheets.length) throw new HttpError(400, "EMPTY", "The workbook has no sheets.");
  return Response.json({ ok: true, fileName: file.name, sheets, notices });
});
