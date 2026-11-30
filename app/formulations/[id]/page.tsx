import { Wizard } from "@/components/formulation/Wizard";

export default async function FormulationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ step?: string }> }) {
  const { id } = await params;
  const { step } = await searchParams;
  return <Wizard id={id} initialStep={step} />;
}
