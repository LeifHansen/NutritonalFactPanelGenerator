import type { DraftComputation, FormulationDraft } from "../formulation/draft";

/** File-name stem shared by every download for a project. */
export const fileBase = (d: Pick<FormulationDraft, "productName">) =>
  (d.productName || "formulation").replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "");

export interface ExportStatus {
  /** True only when nothing blocks the Nutrition Facts panel and the project is not sample data. */
  final: boolean;
  /** Band printed above label artwork; null for final exports. */
  note: string | null;
  /** Appended to file names so drafts and samples cannot be mistaken for final files. */
  suffix: "" | "_DRAFT" | "_SAMPLE";
  /** One-line status written into data exports (JSON, CSV). */
  summary: string;
}

/**
 * The single rule for marking exports. Label artwork, the live preview and the data exports all
 * call this, so a project can never be final in one place and a draft in another.
 */
export function exportStatus(d: Pick<FormulationDraft, "isSample">, c: Pick<DraftComputation, "facts">, renderErrors: string[] = []): ExportStatus {
  if (d.isSample) return { final: false, note: "SAMPLE DATA – NOT FOR PACKAGING", suffix: "_SAMPLE", summary: "SAMPLE DATA - fictional project, not for packaging" };
  const blocked = !c.facts?.finalExportAllowed || renderErrors.length > 0;
  return blocked
    ? { final: false, note: "DRAFT – NOT FOR PACKAGING – UNRESOLVED ISSUES", suffix: "_DRAFT", summary: "DRAFT - unresolved issues" }
    : { final: true, note: null, suffix: "", summary: "Passed all implemented checks" };
}
