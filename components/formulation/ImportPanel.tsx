"use client";
import { useMemo, useState } from "react";
import { Download, Sparkles } from "lucide-react";
import { BatchInputIcon } from "@/components/brand/icons";
import { downloadText } from "@/lib/exports/browserExport";
import { ApiError, errorMessage, getAiReader, readBatchSheet, type AiReader } from "@/lib/formulation/api";
import { ColumnRole, ImportLine, ImportPreview, SheetGrid, extractLines, parseDelimitedText, proposeMapping, scalePercentLines } from "@/lib/imports/batchSheet";
import { ACCEPTED_EXTENSIONS, MAX_UPLOAD_BYTES, TOO_LARGE_MESSAGE } from "@/lib/imports/upload";
import { UNIT_OPTIONS } from "@/lib/formulation/draft";
import { Unit } from "@/lib/units";
import { Badge, Button, Card, Field, Input, Select, cx } from "@/components/shared/ui";

/** Blank template: column names the importer recognises. No ingredient or nutrient data. */
const BATCH_TEMPLATE = ["Product: ", "Finished batch volume: ", "", "Ingredient,Quantity,Unit", ",,", ",,", ",,"].join("\n") + "\n";

const ROLE_OPTIONS: { value: ColumnRole; label: string }[] = [
  { value: "ignore", label: "Ignore" },
  { value: "ingredient", label: "Ingredient" },
  { value: "quantity", label: "Quantity" },
  { value: "unit", label: "Unit" },
  { value: "percent", label: "Formula %" },
  { value: "sku", label: "SKU / item no." },
  { value: "notes", label: "Notes" },
];

/**
 * Upload or paste a batch sheet, review the detected columns, then hand the confirmed lines to the
 * formulation. A PDF is read on the server into one sheet per page. Nothing is saved until the user
 * clicks a "use" button.
 *
 * When the server has an AI service set up, a PDF can also be read by it: for a scan, or when the
 * built-in reading has the rows or columns wrong. That never happens on its own. The user is told
 * where the file goes and presses a button to send it.
 */
export function ImportPanel({ onUse }: { onUse: (lines: ImportLine[], meta: ImportPreview["metadata"], mode: "replace" | "append") => void }) {
  const [mode, setMode] = useState<"upload" | "paste">("upload");
  const [sheets, setSheets] = useState<SheetGrid[] | null>(null);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [headerRow, setHeaderRow] = useState<number>(-1);
  const [columns, setColumns] = useState<ColumnRole[] | null>(null);
  const [pasted, setPasted] = useState("");
  const [error, setError] = useState("");
  const [notices, setNotices] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [batchWeight, setBatchWeight] = useState({ value: "", unit: "kg" as Unit });
  const [fileName, setFileName] = useState("");
  const [dragging, setDragging] = useState(false);
  /** The PDF last chosen, kept in memory so that it can be sent to the AI service if the user asks. */
  const [pdf, setPdf] = useState<File | null>(null);
  const [isScan, setIsScan] = useState(false);
  const [ai, setAi] = useState<AiReader | null>(null);
  const [reader, setReader] = useState<"built-in" | "ai">("built-in");
  /** The built-in reading, kept while the AI reading is shown so the user can go back to it. */
  const [builtIn, setBuiltIn] = useState<{ sheets: SheetGrid[]; notices: string[] } | null>(null);

  const sheet = sheets?.[sheetIdx];

  const loadSheets = (s: SheetGrid[]) => {
    setSheets(s);
    // Pick the first sheet that has a detectable header.
    const idx = Math.max(0, s.findIndex((x) => proposeMapping(x.rows) !== null));
    setSheetIdx(idx);
    const m = proposeMapping(s[idx].rows);
    setHeaderRow(m?.headerRow ?? -1);
    setColumns(m?.columns ?? null);
  };

  const forgetPdf = () => {
    setPdf(null);
    setIsScan(false);
    setReader("built-in");
    setBuiltIn(null);
  };

  const upload = async (f: File) => {
    setError("");
    setNotices([]);
    forgetPdf();
    const isPdf = /\.pdf$/i.test(f.name);
    if (isPdf && ai === null) void getAiReader().then(setAi).catch(() => undefined);
    if (f.size > MAX_UPLOAD_BYTES) {
      setFileName("");
      setSheets(null);
      setError(TOO_LARGE_MESSAGE);
      return;
    }
    setBusy(true);
    setFileName(f.name);
    try {
      const read = await readBatchSheet(f);
      setNotices(read.notices);
      loadSheets(read.sheets);
      if (isPdf) setPdf(f);
    } catch (e) {
      setFileName("");
      setError((e as Error).message);
      setSheets(null);
      // A scan is the one unreadable PDF an AI service can still read.
      if (isPdf && e instanceof ApiError && e.code === "PDF_NO_TEXT") {
        setPdf(f);
        setIsScan(true);
      }
    } finally {
      setBusy(false);
    }
  };

  const readWithAi = async () => {
    if (!pdf) return;
    setError("");
    setBusy(true);
    try {
      const read = await readBatchSheet(pdf, { ai: true });
      setBuiltIn(sheets ? { sheets, notices } : null);
      setNotices(read.notices);
      loadSheets(read.sheets);
      setFileName(pdf.name);
      setReader("ai");
    } catch (e) {
      // Whatever was on screen before stays as it was.
      setError(errorMessage(e, "The AI reading failed. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const backToBuiltIn = () => {
    if (!builtIn) return;
    setNotices(builtIn.notices);
    loadSheets(builtIn.sheets);
    setReader("built-in");
    setBuiltIn(null);
  };

  const changeSheet = (i: number) => {
    setSheetIdx(i);
    const m = sheets ? proposeMapping(sheets[i].rows) : null;
    setHeaderRow(m?.headerRow ?? -1);
    setColumns(m?.columns ?? null);
  };

  const changeHeader = (r: number) => {
    setHeaderRow(r);
    const m = sheet ? proposeMapping(sheet.rows, r) : null;
    setColumns(m?.columns ?? (sheet ? sheet.rows[r]?.map(() => "ignore" as ColumnRole) : null));
  };

  const preview = useMemo<ImportPreview | null>(() => {
    if (!sheet || headerRow < 0 || !columns) return null;
    const base = proposeMapping(sheet.rows, headerRow);
    return extractLines(sheet, { headerRow, columns, headerUnits: columns.map((c, i) => (c === "quantity" ? base?.headerUnits[i] ?? null : null)) });
  }, [sheet, headerRow, columns]);

  const needsScaling = preview?.lines.some((l) => l.quantity === null && l.percent !== null);
  const finalLines = useMemo(() => {
    if (!preview) return [];
    if (!needsScaling || !(Number(batchWeight.value) > 0)) return preview.lines;
    try {
      return scalePercentLines(preview.lines, batchWeight);
    } catch {
      return preview.lines;
    }
  }, [preview, needsScaling, batchWeight]);

  const width = sheet ? Math.min(Math.max(...sheet.rows.slice(0, 50).map((r) => r.length), 0), 12) : 0;

  return (
    <Card title="Import a batch sheet" actions={
      <div className="flex rounded-md border border-line p-0.5 text-xs">
        {(["upload", "paste"] as const).map((m) => (
          <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setSheets(null); setError(""); setNotices([]); setFileName(""); forgetPdf(); }} className={cx("rounded px-2 py-1 pointer-coarse:min-h-11", mode === m ? "bg-primary font-semibold text-white" : "text-ink hover:bg-canvas-deep")}>
            {m === "upload" ? "Upload file" : "Paste table"}
          </button>
        ))}
      </div>
    }>
      <div className="space-y-4">
        {mode === "upload" ? (
          <div className="space-y-2">
            <label
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files?.[0]; if (f) void upload(f); }}
              className={cx("flex cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--radius-panel)] border-2 border-dashed px-4 py-8 text-center text-sm focus-within:outline-3 focus-within:outline-focus", dragging ? "border-primary bg-primary-soft text-primary" : "border-line-strong bg-canvas text-ink hover:bg-canvas-deep")}
            >
              <BatchInputIcon className="h-10 w-10" />
              <span className="font-semibold">{busy ? "Reading…" : fileName ? `Loaded ${fileName}` : "Drop a batch sheet here, or choose a file"}</span>
              <span className="text-xs text-muted">.xlsx, .csv, .tsv or .pdf, up to 4 MB. Nothing is saved until you confirm the mapping.</span>
              <input type="file" accept={ACCEPTED_EXTENSIONS} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
            </label>
            <Button size="sm" variant="ghost" onClick={() => downloadText("batch_sheet_template.csv", "text/csv", BATCH_TEMPLATE)}><Download className="h-4 w-4" aria-hidden />Download a blank template (CSV)</Button>
          </div>
        ) : (
          <div className="space-y-2">
            <textarea value={pasted} onChange={(e) => setPasted(e.target.value)} rows={6} placeholder={"Paste rows copied from a spreadsheet, including the header row.\nIngredient\tQuantity\tUnit"} className="w-full rounded-md border border-line-strong p-2 font-mono text-xs" />
            <Button onClick={() => { setNotices([]); loadSheets([parseDelimitedText(pasted)]); }} disabled={!pasted.trim()}>Read pasted table</Button>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {mode === "upload" && pdf && ai?.available && reader === "built-in" && (
          <section aria-label={`Read with ${ai.provider}`} className="space-y-2 rounded-md border border-line bg-canvas p-3 text-sm">
            <p className="font-semibold">{isScan ? `${ai.provider} can read this scan.` : `Rows or columns not right? ${ai.provider} can read this file instead.`}</p>
            <p className="text-xs text-muted">
              This sends the whole file to Google. On Google&apos;s free plan, Google may use what it receives to improve its products, so do not send a sheet that has to stay confidential. An AI can misread or make up text, so you check the result before anything is used.
            </p>
            <Button size="sm" disabled={busy} onClick={() => void readWithAi()}><Sparkles className="h-4 w-4" aria-hidden />Send to Google and read</Button>
            {busy && <p role="status" className="text-xs text-muted">{ai.provider} is reading the file. This can take a minute.</p>}
          </section>
        )}
        {reader === "ai" && builtIn && (
          <Button size="sm" variant="ghost" onClick={backToBuiltIn}>Go back to the built-in reading</Button>
        )}
        {notices.length > 0 && (
          <ul aria-label="How this file was read" className="space-y-1">
            {notices.map((n, i) => (
              <li key={i} className="flex items-start gap-2 text-xs">
                <Badge tone="amber">Check</Badge>
                <span>{n}</span>
              </li>
            ))}
          </ul>
        )}

        {sheet && (
          <div className="grid gap-3 sm:grid-cols-3">
            {sheets!.length > 1 && (
              <Field label={sheet.origin ? "Page" : "Worksheet"}>
                <Select value={sheetIdx} onChange={(e) => changeSheet(Number(e.target.value))}>
                  {sheets!.map((s, i) => <option key={i} value={i}>{s.name}</option>)}
                </Select>
              </Field>
            )}
            <Field label="Header row" hint={headerRow < 0 ? "No header row found. Pick the row with the column names." : undefined}>
              <Select value={headerRow} onChange={(e) => changeHeader(Number(e.target.value))}>
                <option value={-1}>Choose…</option>
                {sheet.rows.slice(0, 40).map((r, i) => (
                  <option key={i} value={i}>Row {i + 1}: {r.filter((c) => c !== null && c !== "").slice(0, 4).join(" | ").slice(0, 60)}</option>
                ))}
              </Select>
            </Field>
          </div>
        )}

        {sheet && headerRow >= 0 && columns && (
          <div tabIndex={0} role="region" aria-label="Import preview table (scrolls sideways)" className="relative overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr>
                  {Array.from({ length: width }).map((_, i) => (
                    <th key={i} className="p-1 text-left align-bottom font-normal">
                      <Select aria-label={`Column ${i + 1} role`} value={columns[i] ?? "ignore"} onChange={(e) => { const c = [...columns]; c[i] = e.target.value as ColumnRole; setColumns(c); }} className="min-w-28 text-xs">
                        {ROLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </Select>
                      <div className="mt-1 truncate font-medium text-muted">{String(sheet.rows[headerRow]?.[i] ?? "")}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sheet.rows.slice(headerRow + 1, headerRow + 9).map((r, ri) => (
                  <tr key={ri} className="border-t border-line text-muted">
                    {Array.from({ length: width }).map((_, i) => <td key={i} className="truncate p-1">{String(r[i] ?? "")}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {preview && (
          <div className="space-y-3">
            {(preview.metadata.productName || preview.metadata.batchYield) && (
              <p className="text-xs text-muted">
                Found {preview.metadata.productName && <>product name <b>{preview.metadata.productName}</b></>}
                {preview.metadata.productName && preview.metadata.batchYield && " and "}
                {preview.metadata.batchYield && <>batch yield <b>{preview.metadata.batchYield.value} {preview.metadata.batchYield.unit}</b></>}. These fill empty fields; check them.
              </p>
            )}
            {needsScaling && (
              <div className="flex flex-wrap items-end gap-2 rounded-md bg-canvas p-3">
                <Field label="Batch weight for % formula" hint="Percentages are converted to weights from this batch weight.">
                  <div className="flex gap-2">
                    <Input inputMode="decimal" className="w-28" value={batchWeight.value} onChange={(e) => setBatchWeight({ ...batchWeight, value: e.target.value })} />
                    <Select className="w-24" value={batchWeight.unit} onChange={(e) => setBatchWeight({ ...batchWeight, unit: e.target.value as Unit })}>
                      {UNIT_OPTIONS.filter((u) => ["kg", "g", "lb"].includes(u.value)).map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                    </Select>
                  </div>
                </Field>
              </div>
            )}
            <ul className="space-y-1">
              {preview.findings.map((f, i) => (
                <li key={i} className="flex items-start gap-2 text-xs">
                  <Badge tone={f.severity === "blocking" ? "red" : f.severity === "warning" ? "amber" : "slate"}>{f.severity === "blocking" ? "Fix" : f.severity === "warning" ? "Check" : "Note"}</Badge>
                  <span>{f.message}</span>
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted">{finalLines.length} ingredient line(s) ready. You can correct anything in the next step.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" disabled={!finalLines.length} onClick={() => onUse(finalLines, preview.metadata, "replace")}>Use as ingredient list</Button>
              <Button disabled={!finalLines.length} onClick={() => onUse(finalLines, preview.metadata, "append")}>Add to current list</Button>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
