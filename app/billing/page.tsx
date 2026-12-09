import { Suspense } from "react";
import { BillingPanel } from "@/components/billing/BillingPanel";
import { Loading } from "@/components/shared/ui";

export default function BillingPage() {
  return (
    <Suspense fallback={<Loading label="Loading billing…" />}>
      <BillingPanel />
    </Suspense>
  );
}
