import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { extractLines, proposeMapping, type SheetGrid } from "@/lib/imports/batchSheet";
import { PdfReadError } from "@/lib/imports/pdf";
import { numbersNotInSource, readPdfWithAi, TRANSCRIBE_SYSTEM, TRANSCRIPTION_SCHEMA, UNREADABLE } from "@/lib/imports/pdfAi";
import { AiConfigError, AiRequestError, aiReaderStatus, askGeminiAboutDocument, GEMINI_DEFAULT_MODELS } from "@/services/ai/gemini";

/**
 * No test here talks to Google. Each one hands the client a stand-in for `fetch` that answers the
 * way the Interactions API documents, so these tests pin the request this app sends and how it
 * treats each kind of answer. They cannot show that a real model transcribes a sheet correctly.
 */
const fixture = async (name: string) => new Uint8Array(await readFile(path.join(__dirname, "../fixtures/pdf", name)));

type FetchArgs = Parameters<typeof fetch>;
/** A completed interaction whose answer is `value` as JSON, after a thinking step. */
const completed = (value: unknown, extra: Record<string, unknown> = {}) =>
  Response.json({
    id: "test-interaction",
    status: "completed",
    steps: [
      { type: "thought", summary: [{ type: "text", text: "not the answer" }] },
      { type: "model_output", content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }] },
    ],
    ...extra,
  });
const googleError = (status: number, message: string, wrapped = false) => {
  const body = { error: { code: status, message, status: "TEST" } };
  return Response.json(wrapped ? [body] : body, { status });
};
/** A stand-in for fetch that gives the queued responses in order and records what it was sent. */
function fakeFetch(...responses: (Response | Error)[]) {
  const queue = [...responses];
  const mock = vi.fn<(...args: FetchArgs) => Promise<Response>>(async () => {
    const next = queue.shift();
    if (!next) throw new Error("fakeFetch: no response left");
    if (next instanceof Error) throw next;
    return next;
  });
  const sent = (call = 0) => JSON.parse(String((mock.mock.calls[call][1] as RequestInit).body));
  return { fetchImpl: mock as unknown as typeof fetch, mock, sent };
}

const request = {
  document: { data: new Uint8Array([37, 80, 68, 70, 45]), mimeType: "application/pdf" as const },
  system: "Standing rules.",
  prompt: "Do it.",
  schema: { type: "object" },
};
const opts = (f: ReturnType<typeof fakeFetch>) => ({ apiKey: "test-key", fetchImpl: f.fetchImpl });

const TABLE = [
  ["Batch sheet"],
  ["Product: Test Lemon Lime Soda"],
  ["Ingredient", "Weight (kg)", "Formula %"],
  ["Filtered water", "850.00", "85.49"],
  ["Cane sugar", "95.00", "9.55"],
  ["Lemon juice concentrate", "45.50", "4.58"],
];

afterEach(() => vi.unstubAllEnvs());

describe("Gemini client", () => {
  it("is switched off without a key, and never calls out", async () => {
    for (const name of ["GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY"]) vi.stubEnv(name, "");
    expect(aiReaderStatus()).toEqual({ available: false, provider: "Google Gemini" });
    const f = fakeFetch();
    await expect(askGeminiAboutDocument(request, { fetchImpl: f.fetchImpl })).rejects.toBeInstanceOf(AiConfigError);
    expect(f.mock).not.toHaveBeenCalled();
  });

  it("is switched on by any of the accepted key names", () => {
    for (const name of ["GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY"]) {
      vi.unstubAllEnvs();
      for (const other of ["GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY"]) vi.stubEnv(other, other === name ? "k" : "");
      expect(aiReaderStatus().available).toBe(true);
    }
  });

  it("sends the document, the rules and the schema, asks Google not to store it, and keeps the key in a header", async () => {
    vi.stubEnv("GEMINI_MODEL", "");
    vi.stubEnv("GEMINI_API_BASE_URL", "");
    const f = fakeFetch(completed({ ok: true }));
    const answer = await askGeminiAboutDocument(request, opts(f));
    expect(answer).toEqual({ value: { ok: true }, model: GEMINI_DEFAULT_MODELS[0] });

    const [url, init] = f.mock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1/interactions");
    expect(url).not.toContain("test-key");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "content-type": "application/json", "x-goog-api-key": "test-key" });
    expect(f.sent()).toEqual({
      model: GEMINI_DEFAULT_MODELS[0],
      store: false,
      system_instruction: "Standing rules.",
      input: [
        { type: "document", data: "JVBERi0=", mime_type: "application/pdf" },
        { type: "text", text: "Do it." },
      ],
      response_format: { type: "text", mime_type: "application/json", schema: { type: "object" } },
    });
  });

  it("uses the model and address from the environment when they are set", async () => {
    vi.stubEnv("GEMINI_MODEL", " my-model ");
    vi.stubEnv("GEMINI_API_BASE_URL", "http://127.0.0.1:9/v1/");
    const f = fakeFetch(completed({}));
    expect((await askGeminiAboutDocument(request, opts(f))).model).toBe("my-model");
    expect(f.mock.mock.calls[0][0]).toBe("http://127.0.0.1:9/v1/interactions");
    expect(f.sent().model).toBe("my-model");
  });

  it("moves to the next model when one is over quota, retired or overloaded", async () => {
    for (const status of [429, 404, 503]) {
      const f = fakeFetch(googleError(status, "no"), completed({ n: 1 }));
      const answer = await askGeminiAboutDocument(request, { ...opts(f), models: ["first", "second"] });
      expect(answer).toEqual({ value: { n: 1 }, model: "second" });
      expect([f.sent(0).model, f.sent(1).model]).toEqual(["first", "second"]);
    }
  });

  it("says so when every model is over quota", async () => {
    const f = fakeFetch(googleError(429, "quota"), googleError(429, "quota"));
    const error = await askGeminiAboutDocument(request, { ...opts(f), models: ["a", "b"] }).catch((e) => e);
    expect(error).toBeInstanceOf(AiRequestError);
    expect(error).toMatchObject({ reason: "quota", status: 429 });
    expect(error.message).toMatch(/free quota is used up/);
  });

  it("names the key when Google rejects it, without trying another model", async () => {
    for (const response of [googleError(403, "denied"), googleError(401, "denied"), googleError(400, "API key not valid. Please pass a valid API key.")]) {
      const f = fakeFetch(response);
      const error = await askGeminiAboutDocument(request, { ...opts(f), models: ["a", "b"] }).catch((e) => e);
      expect(error).toMatchObject({ reason: "auth" });
      expect(error.message).toMatch(/GEMINI_API_KEY/);
      expect(error.message).not.toContain("test-key");
      expect(f.mock).toHaveBeenCalledTimes(1);
    }
  });

  it("names the model when Google does not offer it", async () => {
    const f = fakeFetch(googleError(404, "not found"));
    const error = await askGeminiAboutDocument(request, { ...opts(f), models: ["gone-model"] }).catch((e) => e);
    expect(error).toMatchObject({ reason: "model" });
    expect(error.message).toMatch(/"gone-model".*GEMINI_MODEL/);
  });

  it("passes on Google's own explanation for other errors, also when the body is wrapped in a list", async () => {
    for (const wrapped of [false, true]) {
      const f = fakeFetch(googleError(400, "The document has too many pages.", wrapped));
      const error = await askGeminiAboutDocument(request, opts(f)).catch((e) => e);
      expect(error).toMatchObject({ reason: "failed", status: 400 });
      expect(error.message).toBe("The AI service returned an error (HTTP 400): The document has too many pages.");
    }
    const f = fakeFetch(new Response("<html>bad gateway</html>", { status: 500 }));
    await expect(askGeminiAboutDocument(request, opts(f))).rejects.toThrow("The AI service returned an error (HTTP 500).");
  });

  it("refuses an answer that is cut short, missing, or not JSON", async () => {
    const cut = fakeFetch(completed({ pages: [] }, { status: "incomplete" }));
    await expect(askGeminiAboutDocument(request, opts(cut))).rejects.toThrow(/stopped before it finished/);

    const none = fakeFetch(Response.json({ status: "completed", steps: [{ type: "thought" }] }));
    expect(await askGeminiAboutDocument(request, opts(none)).catch((e) => e)).toMatchObject({ reason: "blocked" });

    const garbled = fakeFetch(completed('{"pages": [')); // not valid JSON
    await expect(askGeminiAboutDocument(request, opts(garbled))).rejects.toThrow(/could not be understood/);
  });

  it("explains a timeout and a network failure", async () => {
    const timeout = Object.assign(new Error("timed out"), { name: "TimeoutError" });
    await expect(askGeminiAboutDocument(request, opts(fakeFetch(timeout)))).rejects.toThrow(/took too long/);
    await expect(askGeminiAboutDocument(request, opts(fakeFetch(new TypeError("fetch failed"))))).rejects.toThrow(/could not be reached/);
  });
});

describe("numbers checked against the PDF's own text", () => {
  const sheet = (rows: SheetGrid["rows"]): SheetGrid => ({ name: "Page 1", rows, formulaCells: [], origin: "pdf-ai" });

  it("finds the cells whose numbers are not in the source", () => {
    const source = "Filtered water 850.00 85.49 Cane sugar 95.00 9.55 batch 1,000 L";
    const sheets = [sheet([["Filtered water", "850.00", "85.49"], ["Cane sugar", "96.00", "9.55"], ["Batch", "1,000 L", null], ["Vitamin B12", null, "0.5"]])];
    expect(numbersNotInSource(sheets, source)).toEqual([
      { sheet: "Page 1", row: 1, cell: "96.00" },
      { sheet: "Page 1", row: 3, cell: "Vitamin B12" },
      { sheet: "Page 1", row: 3, cell: "0.5" },
    ]);
  });

  it("does not accept a number just because its digits appear inside another one", () => {
    expect(numbersNotInSource([sheet([["Sugar", "5.00"]])], "Sugar 95.00")).toEqual([{ sheet: "Page 1", row: 0, cell: "5.00" }]);
    expect(numbersNotInSource([sheet([["Sugar", "95.00"]])], "Sugar 95.00")).toEqual([]);
  });
});

describe("AI reading of a PDF", () => {
  it("turns the transcription into sheets that go through the normal import checks", async () => {
    const data = await fixture("plain-table.pdf");
    const original = Buffer.from(data).toString("base64");
    const f = fakeFetch(completed({ pages: [{ page: 1, rows: TABLE }] }));
    const { sheets, notices, model } = await readPdfWithAi(data, opts(f));

    // The whole, untouched file is what goes to the service, with the transcription rules.
    expect(f.sent().input[0]).toEqual({ type: "document", data: original, mime_type: "application/pdf" });
    expect(f.sent().system_instruction).toBe(TRANSCRIBE_SYSTEM);
    expect(f.sent().response_format.schema).toEqual(TRANSCRIPTION_SCHEMA);

    expect(model).toBe(GEMINI_DEFAULT_MODELS[0]);
    expect(sheets.map((s) => [s.name, s.origin])).toEqual([["Page 1", "pdf-ai"]]);
    expect(sheets[0].rows[0]).toEqual(["Batch sheet", null, null]);
    expect(sheets[0].rows[3]).toEqual(["Filtered water", "850.00", "85.49"]);
    expect(notices).toEqual([
      `This reading came from Google Gemini (${GEMINI_DEFAULT_MODELS[0]}), not from the built-in reader.`,
      expect.stringMatching(/^Every number in the AI reading also occurs in the PDF's own text\./),
    ]);

    const preview = extractLines(sheets[0], proposeMapping(sheets[0].rows)!);
    expect(preview.lines.map((l) => [l.name, l.quantity, l.unit])).toEqual([
      ["Filtered water", "850", "kg"],
      ["Cane sugar", "95", "kg"],
      ["Lemon juice concentrate", "45.5", "kg"],
    ]);
    expect(preview.metadata.productName).toBe("Test Lemon Lime Soda");
    expect(preview.findings[0]).toMatchObject({ severity: "warning", message: expect.stringMatching(/read from a PDF by an AI service/) });
  });

  it("points at a number the PDF does not contain", async () => {
    const rows = TABLE.map((r) => (r[0] === "Cane sugar" ? ["Cane sugar", "96.00", "9.55"] : r));
    const f = fakeFetch(completed({ pages: [{ page: 1, rows }] }));
    const { notices } = await readPdfWithAi(await fixture("plain-table.pdf"), opts(f));
    expect(notices[1]).toBe(`1 cell has a number that the PDF's own text does not contain, starting with "96.00" (Page 1, row 5). The AI may have misread them. Check these first.`);
  });

  it("reads a scan, and says that it could not be checked", async () => {
    const f = fakeFetch(completed({ pages: [{ page: 1, rows: [["Ingredient", "Qty", "Unit"], ["Cane sugar", UNREADABLE, "kg"], ["Water", "850", "kg"]] }] }));
    const { sheets, notices } = await readPdfWithAi(await fixture("no-text.pdf"), opts(f));
    expect(sheets).toHaveLength(1);
    expect(notices.slice(1)).toEqual([
      expect.stringMatching(/^This file is a scan with no text of its own, so the AI reading could not be checked/),
      `The AI could not read 1 cell, shown as ${UNREADABLE}. Fill it in from the original.`,
    ]);
    // An unreadable quantity is never taken for a number: the line arrives without one and is flagged.
    const preview = extractLines(sheets[0], proposeMapping(sheets[0].rows)!);
    const sugar = preview.lines.find((l) => l.name === "Cane sugar")!;
    expect(sugar.quantity).toBeNull();
    expect(sugar.issues.length).toBeGreaterThan(0);
  });

  it("tidies what comes back: ragged rows, numbers, blanks and empty pages", async () => {
    const f = fakeFetch(
      completed({
        pages: [
          { page: 1, rows: [["Ingredient", "Qty", "Unit"], ["  Cane\n sugar ", 95, "kg"], ["", null], [], ["Water", "850"]] },
          { page: 2, rows: [] },
          { page: 3, rows: [["Ingredient", "Qty", "Unit"], ["Citric acid", "2.25", "kg"]] },
        ],
      }),
    );
    const { sheets } = await readPdfWithAi(await fixture("no-text.pdf"), opts(f));
    expect(sheets.map((s) => s.name)).toEqual(["All pages", "Page 1", "Page 3"]);
    expect(sheets[1].rows).toEqual([["Ingredient", "Qty", "Unit"], ["Cane sugar", "95", "kg"], ["Water", "850", null]]);
    expect(sheets[0].rows).toHaveLength(5);
    expect(sheets.every((s) => s.origin === "pdf-ai")).toBe(true);
  });

  it("sends nothing when the file cannot be opened at all", async () => {
    const f = fakeFetch();
    const error = await readPdfWithAi(await fixture("password-protected.pdf"), opts(f)).catch((e) => e);
    expect(error).toBeInstanceOf(PdfReadError);
    expect(error.kind).toBe("password");
    expect(f.mock).not.toHaveBeenCalled();
  });

  it("refuses an answer in the wrong shape, or with nothing in it", async () => {
    const wrong = fakeFetch(completed({ rows: [["Sugar", "1"]] }));
    await expect(readPdfWithAi(await fixture("no-text.pdf"), opts(wrong))).rejects.toThrow(/not in the expected form/);
    const empty = fakeFetch(completed({ pages: [{ page: 1, rows: [[""]] }] }));
    await expect(readPdfWithAi(await fixture("no-text.pdf"), opts(empty))).rejects.toThrow(/found nothing to read/);
  });
});
