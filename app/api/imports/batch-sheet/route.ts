import { handle, HttpError, limitRequests, requireAuth } from "@/lib/server/http";
import { parseDelimitedText } from "@/lib/imports/batchSheet";
import { MAX_UPLOAD_BYTES, readXlsx, validateUpload } from "@/lib/imports/xlsx";

export const runtime = "nodejs";

/** POST multipart/form-data with `file` → { ok, sheets: SheetGrid[] }. Nothing is stored. */
export const POST = handle(async (req: Request) => {
  await requireAuth();
  limitRequests(req, "import", 30, 60_000, "Too many uploads. Try again in a minute.");
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_UPLOAD_BYTES + 64 * 1024) throw new HttpError(413, "TOO_LARGE", "File is larger than 5 MB.");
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
  let sheets;
  try {
    sheets = check.kind === "xlsx" ? await readXlsx(bytes.buffer as ArrayBuffer) : [{ ...parseDelimitedText(new TextDecoder().decode(bytes)), name: file.name }];
  } catch {
    throw new HttpError(400, "UNREADABLE", "The file could not be read. Check that it is a valid .xlsx or .csv file.");
  }
  if (!sheets.length) throw new HttpError(400, "EMPTY", "The workbook has no sheets.");
  return Response.json({ ok: true, fileName: file.name, sheets });
});
