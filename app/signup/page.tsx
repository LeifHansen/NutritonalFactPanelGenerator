import { Suspense } from "react";
import { AuthForm } from "@/components/auth/AuthForm";
import { APP_NAME } from "@/lib/brand";

export const metadata = { title: `Create account · ${APP_NAME}` };

export default function SignupPage() {
  return <Suspense><AuthForm mode="signup" /></Suspense>;
}
