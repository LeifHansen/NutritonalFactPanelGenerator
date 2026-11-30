import type { FormulationDraft } from "@/lib/formulation/draft";

/**
 * Applies a change to the working draft. Pass a function when the change depends on the current
 * draft (lists, nested objects, anything applied after an await), so an edit made in the meantime
 * is never overwritten with stale data.
 */
export type UpdateDraft = (patch: Partial<FormulationDraft> | ((current: FormulationDraft) => Partial<FormulationDraft>)) => void;
