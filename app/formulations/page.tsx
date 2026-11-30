import Link from "next/link";
import { FormulationList } from "@/components/formulation/FormulationList";
import { Card } from "@/components/shared/ui";

export default function FormulationsPage() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Formulations</h1>
        <Link href="/formulations/new" className="rounded-md bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800">Create new beverage</Link>
      </div>
      <Card><FormulationList showSearch /></Card>
    </div>
  );
}
