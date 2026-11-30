import "server-only";

/**
 * Small fixed-window, in-memory rate limiter per key (single instance). Replace with a shared
 * store when scaling out.
 */
const windows = new Map<string, { start: number; count: number; windowMs: number }>();

/** Above this many keys, expired windows are swept so the map cannot grow without bound. */
const SWEEP_THRESHOLD = 5_000;

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (windows.size >= SWEEP_THRESHOLD) {
    for (const [k, w] of windows) if (now - w.start > w.windowMs) windows.delete(k);
  }
  const w = windows.get(key);
  if (!w || now - w.start > windowMs) {
    windows.set(key, { start: now, count: 1, windowMs });
    return true;
  }
  w.count++;
  return w.count <= limit;
}

/** Number of keys currently tracked (for tests and diagnostics). */
export const rateLimitKeyCount = () => windows.size;

export const clientKey = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
