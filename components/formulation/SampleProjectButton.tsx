"use client";
import { useState } from "react";
import { Sparkles } from "lucide-react";
import { ApiError, createDraft } from "@/lib/formulation/api";
import { sampleDraft } from "@/lib/formulation/sample";
import { Button } from "@/components/shared/ui";

/** Creates the fictional sample project in the user's workspace and opens it. */
export function SampleProjectButton({ variant = "secondary" }: { variant?: "secondary" | "primary" | "ghost" }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const { draft } = await createDraft(sampleDraft());
      window.location.assign(`/formulations/${draft.id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not create the sample project.");
      setBusy(false);
    }
  };
  return (
    <span className="inline-flex flex-col gap-1">
      <Button variant={variant} onClick={() => void create()} disabled={busy}><Sparkles className="h-4 w-4" aria-hidden />{busy ? "Creating sample…" : "Try the sample project"}</Button>
      {error && <span role="alert" className="text-xs text-danger">{error}</span>}
    </span>
  );
}
