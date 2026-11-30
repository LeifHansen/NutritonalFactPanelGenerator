import { Suspense } from "react";
import { AuthForm } from "@/components/auth/AuthForm";

export const metadata = { title: "Create account · Beverage Label Studio" };

export default function SignupPage() {
  return <Suspense><AuthForm mode="signup" /></Suspense>;
}
