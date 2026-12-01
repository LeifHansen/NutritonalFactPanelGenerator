"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, CircleAlert, CloudOff, Loader2 } from "lucide-react";
import type { FormulationDraft } from "@/lib/formulation/draft";
import { ApiError, errorMessage, saveDraft } from "@/lib/formulation/api";
import { Button } from "@/components/shared/ui";

type SaveState = "saved" | "saving" | "error" | "conflict";

/** Everything the server stores for the working copy; history and timestamps do not count as edits. */
const workingKey = (d: FormulationDraft) => {
  const { history: _h, updatedAt: _u, ...rest } = d; // eslint-disable-line @typescript-eslint/no-unused-vars
  return JSON.stringify(rest);
};

/**
 * Autosave with optimistic concurrency. Saves run one at a time; edits made while a save is in
 * flight are coalesced into the next save. A version conflict stops autosave until reload.
 */
export function useAutosave(draft: FormulationDraft | null) {
  const version = useRef(0);
  const lastSaved = useRef("");
  const pending = useRef<FormulationDraft | null>(null);
  const inFlight = useRef<Promise<void> | null>(null);
  const stateRef = useRef<SaveState>("saved");
  const [state, setStateRaw] = useState<SaveState>("saved");
  const [message, setMessage] = useState("");
  const setState = (s: SaveState) => { stateRef.current = s; setStateRaw(s); };

  const loop = useCallback(async () => {
    while (pending.current) {
      const d = pending.current;
      pending.current = null;
      const key = workingKey(d);
      if (key === lastSaved.current) continue;
      setState("saving");
      try {
        const r = await saveDraft(d, version.current);
        version.current = r.version;
        lastSaved.current = key;
        setState("saved");
      } catch (e) {
        const conflict = e instanceof ApiError && e.status === 409;
        // Keep the unsaved edit for Retry (and the leave-page warning) unless it can never apply.
        pending.current = conflict ? null : d;
        setState(conflict ? "conflict" : "error");
        setMessage(errorMessage(e, "Could not save."));
        return;
      }
    }
  }, []);

  const queue = useCallback((d: FormulationDraft) => {
    if (stateRef.current === "conflict") return;
    pending.current = d;
    if (!inFlight.current) {
      inFlight.current = loop().finally(() => { inFlight.current = null; });
    }
  }, [loop]);

  /** Saves immediately and waits. Resolves to true when the server has the latest working copy. */
  const flush = useCallback(async (d: FormulationDraft) => {
    queue(d);
    while (inFlight.current) await inFlight.current;
    return stateRef.current === "saved";
  }, [queue]);

  const init = useCallback((d: FormulationDraft, v: number) => {
    version.current = v;
    lastSaved.current = workingKey(d);
  }, []);

  useEffect(() => {
    if (!draft || !lastSaved.current) return;
    if (workingKey(draft) === lastSaved.current) return;
    const t = setTimeout(() => queue(draft), 600);
    return () => clearTimeout(t);
  }, [draft, queue]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (stateRef.current !== "saved" || pending.current) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const retry = () => draft && queue(draft);
  return { state, message, init, flush, retry };
}

export function SaveStatus({ state, message, retry }: { state: SaveState; message: string; retry: () => void }) {
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-1.5 text-xs">
      {state === "saving" && <><Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden />Saving…</>}
      {state === "saved" && <><Check className="h-3.5 w-3.5 text-success" aria-hidden />All changes saved</>}
      {state === "error" && <><CloudOff className="h-3.5 w-3.5 text-danger" aria-hidden /><span className="text-danger">Not saved. {message}</span><Button variant="ghost" onClick={retry}>Retry</Button></>}
      {state === "conflict" && <><CircleAlert className="h-3.5 w-3.5 text-danger" aria-hidden /><span className="text-danger">{message}</span><Button variant="ghost" onClick={() => window.location.reload()}>Reload</Button></>}
    </div>
  );
}
