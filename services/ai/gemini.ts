import "server-only";

/**
 * Server-only client for Google's Gemini API (Interactions API), used to transcribe documents the
 * built-in readers cannot handle, such as scanned PDFs.
 *
 * - The key is read from GEMINI_API_KEY (GOOGLE_API_KEY and GOOGLE_GENERATIVE_AI_API_KEY are
 *   accepted too) and never reaches the browser. Without a key the feature is switched off.
 * - Requests ask Google not to store the interaction (`store: false`). What Google does with the
 *   content otherwise depends on the plan behind the key: on the free tier Google may use it to
 *   improve its products. The user is told this before anything is sent.
 * - The model's answer must match a JSON schema, and callers validate it again before use.
 * - GEMINI_MODEL picks one model instead of the default list. GEMINI_API_BASE_URL points the client
 *   at another address; the end-to-end tests use it to talk to a stand-in instead of Google.
 *
 * Docs: https://ai.google.dev/gemini-api/docs/interactions/document-processing and
 * https://ai.google.dev/api/interactions-api
 */
export const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1";
/** Tried in order. A later one is used when an earlier one is over its quota or has been retired. */
export const GEMINI_DEFAULT_MODELS = ["gemini-3.8-flash", "gemini-3.6-flash"];
const REQUEST_TIMEOUT_MS = 120_000;

/** No key on this server: the feature is not set up. */
export class AiConfigError extends Error {}
/** The AI service did not give a usable answer. The message is written for the person using the app. */
export class AiRequestError extends Error {
  constructor(message: string, public status: number, public reason: "auth" | "quota" | "model" | "blocked" | "failed") {
    super(message);
  }
}

export interface GeminiOptions {
  apiKey?: string;
  models?: string[];
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

const envKey = () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";

/** Whether AI reading can be offered, and which service it uses. Safe to send to the browser. */
export function aiReaderStatus(): { available: boolean; provider: string } {
  return { available: envKey() !== "", provider: "Google Gemini" };
}

export interface GeminiDocumentRequest {
  /** The file to read. */
  document: { data: Uint8Array; mimeType: "application/pdf" };
  /** Standing rules for the model. */
  system: string;
  /** What to do with this document. */
  prompt: string;
  /** JSON schema the answer must follow. */
  schema: Record<string, unknown>;
}

/** Google's error body is `{ error: { message } }`, sometimes wrapped in an array. */
function googleMessage(body: unknown): string {
  const first = Array.isArray(body) ? body[0] : body;
  const message = (first as { error?: { message?: unknown } } | null)?.error?.message;
  return typeof message === "string" ? message.slice(0, 300) : "";
}

function failure(status: number, model: string, detail: string): AiRequestError {
  if (status === 429) return new AiRequestError("The AI service's free quota is used up for now. Wait a minute and try again, or try later today.", status, "quota");
  if (status === 401 || status === 403 || (status === 400 && /api key/i.test(detail))) {
    return new AiRequestError("Google did not accept this server's Gemini API key. Check GEMINI_API_KEY in the server settings.", status, "auth");
  }
  if (status === 404) return new AiRequestError(`Google does not offer the model "${model}" to this key. Set GEMINI_MODEL on the server to a current model.`, status, "model");
  return new AiRequestError(`The AI service returned an error (HTTP ${status})${detail ? `: ${detail}` : "."}`, status, "failed");
}

/** The text of the model's answer: the text parts of the last model output step. */
function outputText(interaction: unknown): string {
  const steps = (interaction as { steps?: unknown } | null)?.steps;
  if (!Array.isArray(steps)) return "";
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i] as { type?: unknown; content?: unknown };
    if (step?.type !== "model_output" || !Array.isArray(step.content)) continue;
    const text = step.content.map((c: { type?: unknown; text?: unknown }) => (c?.type === "text" && typeof c.text === "string" ? c.text : "")).join("");
    if (text) return text;
  }
  return "";
}

/**
 * Sends one document with instructions and returns the parsed JSON answer and the model that gave
 * it. Throws AiConfigError when no key is set and AiRequestError for anything the service refuses.
 */
export async function askGeminiAboutDocument(request: GeminiDocumentRequest, opts: GeminiOptions = {}): Promise<{ value: unknown; model: string }> {
  const apiKey = opts.apiKey ?? envKey();
  if (!apiKey) throw new AiConfigError("GEMINI_API_KEY is not set. Create a free key at https://aistudio.google.com/apikey and add it to the server environment.");
  const configured = process.env.GEMINI_MODEL?.trim();
  const models = opts.models ?? (configured ? [configured] : GEMINI_DEFAULT_MODELS);
  const baseUrl = (opts.baseUrl || process.env.GEMINI_API_BASE_URL || GEMINI_BASE_URL).replace(/\/+$/, "");
  const doFetch = opts.fetchImpl ?? fetch;
  const data = Buffer.from(request.document.data).toString("base64");

  let last: AiRequestError | null = null;
  for (const model of models) {
    let res: Response;
    try {
      res = await doFetch(`${baseUrl}/interactions`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        body: JSON.stringify({
          model,
          store: false,
          system_instruction: request.system,
          input: [
            { type: "document", data, mime_type: request.document.mimeType },
            { type: "text", text: request.prompt },
          ],
          response_format: { type: "text", mime_type: "application/json", schema: request.schema },
        }),
      });
    } catch (e) {
      const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      throw new AiRequestError(timedOut ? "The AI service took too long to answer. Try again, or try a file with fewer pages." : "The AI service could not be reached. Try again in a moment.", 504, "failed");
    }
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      last = failure(res.status, model, googleMessage(body));
      // Another model may still have quota, or may have replaced a retired one.
      if (res.status === 429 || res.status === 404 || res.status === 503) continue;
      throw last;
    }
    const status = (body as { status?: unknown } | null)?.status;
    const text = outputText(body);
    if (status !== "completed" || !text) {
      throw new AiRequestError(
        text ? "The AI service stopped before it finished reading the file. Try a file with fewer pages." : "The AI service gave no answer for this file. It may have declined to read it.",
        502,
        text ? "failed" : "blocked",
      );
    }
    try {
      return { value: JSON.parse(text), model };
    } catch {
      throw new AiRequestError("The AI service's answer could not be understood. Try again.", 502, "failed");
    }
  }
  throw last ?? new AiRequestError("No AI model is configured.", 500, "model");
}
