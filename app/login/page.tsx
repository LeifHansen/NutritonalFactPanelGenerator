import { Suspense } from "react";
import { AuthForm } from "@/components/auth/AuthForm";
import { APP_NAME } from "@/lib/brand";

export const metadata = { title: `Log in · ${APP_NAME}` };

export default function LoginPage() {
  return <Suspense><AuthForm mode="login" /></Suspense>;
}
