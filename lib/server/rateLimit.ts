import "server-only";

/** Small fixed-window, in-memory rate limiter per key (single instance). Replace with a shared store when scaling out. */
const windows = new Map<string, { start: number; count: number }>();

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const w = windows.get(key);
  if (!w || now - w.start > windowMs) {
    windows.set(key, { start: now, count: 1 });
    return true;
  }
  w.count++;
  return w.count <= limit;
}

export const clientKey = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";

export const apiError = (status: number, code: string, message: string) => Response.json({ ok: false, error: { code, message } }, { status });
