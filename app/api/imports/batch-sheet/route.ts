import { handle, requireAuth } from "@/lib/server/http";
import { parseDelimitedText } from "@/lib/imports/batchSheet";
import { MAX_UPLOAD_BYTES, readXlsx, validateUpload } from "@/lib/imports/xlsx";
import { apiError, clientKey, rateLimit } from "@/lib/server/rateLimit";

export const runtime = "nodejs";

/** POST multipart/form-data with `file` → { ok, sheets: SheetGrid[] }. Nothing is stored. */
async function post(req: Request) {
  if (!rateLimit(`import:${clientKey(req)}`, 30, 60_000)) return apiError(429, "RATE_LIMITED", "Too many uploads. Try again in a minute.");
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_UPLOAD_BYTES + 64 * 1024) return apiError(413, "TOO_LARGE", "File is larger than 5 MB.");
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return apiError(400, "BAD_REQUEST", "Expected a file upload.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) return apiError(400, "NO_FILE", "Choose a file to upload.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = validateUpload(file.name, bytes);
  if ("error" in check) return apiError(400, "INVALID_FILE", check.error);
  try {
    const sheets = check.kind === "xlsx" ? await readXlsx(bytes.buffer as ArrayBuffer) : [{ ...parseDelimitedText(new TextDecoder().decode(bytes)), name: file.name }];
    if (!sheets.length) return apiError(400, "EMPTY", "The workbook has no sheets.");
    return Response.json({ ok: true, fileName: file.name, sheets });
  } catch {
    return apiError(400, "UNREADABLE", "The file could not be read. Check that it is a valid .xlsx or .csv file.");
  }
}

export const POST = handle(async (req: Request) => {
  await requireAuth(req);
  return post(req);
});
