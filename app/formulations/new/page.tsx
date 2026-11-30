"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { emptyDraft } from "@/lib/formulation/draft";
import { ApiError, createDraft } from "@/lib/formulation/api";

export default function NewFormulation() {
  const router = useRouter();
  const started = useRef(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    createDraft(emptyDraft())
      .then(({ draft }) => router.replace(`/formulations/${draft.id}`))
      .catch((e) => setError(e instanceof ApiError ? e.message : "Could not create the formulation."));
  }, [router]);
  return error ? <p role="alert" className="text-sm text-red-700">{error}</p> : <p className="text-sm text-slate-500">Creating formulation…</p>;
}
