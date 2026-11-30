import { Wizard } from "@/components/formulation/Wizard";

export default async function FormulationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Wizard id={id} />;
}
