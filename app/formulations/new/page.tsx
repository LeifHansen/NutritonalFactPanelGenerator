"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { emptyDraft } from "@/lib/formulation/draft";
import { saveDraft } from "@/lib/formulation/storage";

export default function NewFormulation() {
  const router = useRouter();
  useEffect(() => {
    const d = emptyDraft();
    saveDraft(d);
    router.replace(`/formulations/${d.id}`);
  }, [router]);
  return <p className="text-sm text-slate-500">Creating formulation…</p>;
}
