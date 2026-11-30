import { Plus } from "lucide-react";
import { FormulationList } from "@/components/formulation/FormulationList";
import { SampleProjectButton } from "@/components/formulation/SampleProjectButton";
import { Card, LinkButton } from "@/components/shared/ui";

const STAGES = { review: "Choose a project to validate", export: "Choose a project to export" } as const;

export default async function FormulationsPage({ searchParams }: { searchParams: Promise<{ stage?: string }> }) {
  const { stage: raw } = await searchParams;
  const stage = raw === "review" || raw === "export" ? raw : undefined;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Projects</p>
          <h1 className="font-display text-3xl leading-tight">{stage ? STAGES[stage] : "Your batches"}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <SampleProjectButton />
          <LinkButton href="/formulations/new" variant="primary"><Plus className="h-4 w-4" aria-hidden />Start a new batch</LinkButton>
        </div>
      </div>
      <Card><FormulationList showSearch stage={stage} /></Card>
    </div>
  );
}
