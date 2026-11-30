import "server-only";
import { UsdaConfigError, UsdaRequestError } from "@/services/usda/client";
import { HttpError } from "./http";

/**
 * Maps a failed USDA call to the API error the browser shows. Shared by the USDA routes so the
 * wording and status codes stay the same everywhere.
 */
export function usdaHttpError(e: unknown, notFoundMessage?: string): HttpError {
  if (e instanceof UsdaConfigError) return new HttpError(503, "USDA_NOT_CONFIGURED", "USDA lookup is not set up on this server. An administrator needs to add a free USDA API key.");
  if (e instanceof UsdaRequestError) {
    if (e.status === 404 && notFoundMessage) return new HttpError(404, "USDA_ERROR", notFoundMessage);
    return new HttpError(502, "USDA_ERROR", `USDA FoodData Central did not respond normally (HTTP ${e.status}).`);
  }
  return new HttpError(502, "USDA_UNREACHABLE", "USDA FoodData Central could not be reached.");
}
