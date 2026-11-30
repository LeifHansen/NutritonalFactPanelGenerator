import Link from "next/link";
import { FileUp, FlaskConical, Plus } from "lucide-react";
import { FormulationList } from "@/components/formulation/FormulationList";
import { Card } from "@/components/shared/ui";

export default function Dashboard() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Batch sheet to label</h1>
          <p className="text-sm text-slate-600">Upload a batch sheet, verify the ingredients, configure the packaging, and review the Nutrition Facts values.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/formulations/new" className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800"><Plus className="h-4 w-4" />Create new beverage</Link>
          <Link href="/formulations/new" className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50"><FileUp className="h-4 w-4" />Upload batch sheet</Link>
          <Link href="/ingredients" className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50"><FlaskConical className="h-4 w-4" />Add ingredient</Link>
        </div>
      </div>
      <Card title="Recent formulations" actions={<Link href="/formulations" className="text-xs text-teal-700 hover:underline">All formulations</Link>}>
        <FormulationList limit={8} />
      </Card>
    </div>
  );
}
