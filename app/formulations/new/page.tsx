"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { emptyDraft } from "@/lib/formulation/draft";
import { createDraft, errorMessage } from "@/lib/formulation/api";

export default function NewFormulation() {
  const router = useRouter();
  const started = useRef(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    createDraft(emptyDraft())
      .then(({ draft }) => router.replace(`/formulations/${draft.id}`))
      .catch((e) => setError(errorMessage(e, "Could not create the formulation.")));
  }, [router]);
  return error ? <p role="alert" className="text-sm text-danger">{error}</p> : <p className="text-sm text-muted">Creating formulation…</p>;
}
