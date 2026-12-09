import Link from "next/link";
import { FileUp, Plus } from "lucide-react";
import { FormulationList } from "@/components/formulation/FormulationList";
import { SampleProjectButton } from "@/components/formulation/SampleProjectButton";
import { Hero, WorkflowTiles } from "@/components/brand/Hero";
import { InDevelopment } from "@/components/brand/InDevelopment";
import { Card, LinkButton } from "@/components/shared/ui";

export default function Dashboard() {
  return (
    <div className="space-y-6">
      <Hero>
        <LinkButton href="/formulations/new" className="border-2 border-ink bg-lemon text-ink shadow-[0_2px_0_0_var(--color-ink)] hover:bg-lemon-soft"><Plus className="h-4 w-4" aria-hidden />Start a new batch</LinkButton>
        <Link href="/formulations/new" className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border-2 border-canvas/70 px-3.5 py-1.5 text-sm font-medium text-canvas hover:bg-white/10 pointer-coarse:min-h-11"><FileUp className="h-4 w-4" aria-hidden />Upload batch sheet</Link>
      </Hero>
      <WorkflowTiles />
      <Card kicker="Projects" title="Recent batches" actions={<><SampleProjectButton variant="ghost" /><LinkButton href="/formulations" size="sm" variant="ghost">All projects</LinkButton></>}>
        <FormulationList limit={8} />
      </Card>
      <InDevelopment />
    </div>
  );
}
