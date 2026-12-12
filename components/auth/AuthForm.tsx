"use client";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BrandPanel } from "@/components/brand/BrandPanel";
import { Button, Field, Input } from "@/components/shared/ui";
import { PLAN } from "@/lib/billing/access";

/** Only same-site relative paths are allowed as a post-login destination. */
function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const body = mode === "signup" ? { email, password, name: name || undefined, organizationName: organizationName || undefined } : { email, password };
    try {
      const res = await fetch(`/api/auth/${mode}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.error?.message ?? "Something went wrong. Try again.");
      window.location.assign(safeNext(params.get("next")));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  };

  return (
    // The form comes first in the page and on phones; on wide screens the brand panel sits to its left.
    <div className="mx-auto grid max-w-sm items-center gap-10 lg:max-w-4xl lg:grid-cols-[1fr_24rem] lg:gap-14">
      <form onSubmit={submit} className="space-y-4 rounded-[var(--radius-panel)] border border-line bg-white p-6 lg:order-last" noValidate>
        <h1 className="font-display text-2xl leading-tight">{mode === "login" ? "Log in" : "Create your workspace"}</h1>
        {mode === "signup" && <p className="text-sm text-muted">Free for {PLAN.trialDays} days, no card needed. Then {PLAN.priceLabel}.</p>}
        {mode === "signup" && (
          <>
            <Field label="Your name"><Input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Company or workspace name" hint="You can invite teammates later"><Input autoComplete="organization" value={organizationName} onChange={(e) => setOrganizationName(e.target.value)} /></Field>
          </>
        )}
        <Field label="Email"><Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password" hint={mode === "signup" ? "At least 10 characters" : undefined}>
          <Input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "signup" ? 10 : undefined} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <Button type="submit" variant="primary" disabled={busy} className="w-full justify-center">{busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}</Button>
        <p className="text-sm text-muted">
          {mode === "login" ? <>New here? <Link className="text-primary underline" href="/signup">Create an account</Link></> : <>Already have an account? <Link className="text-primary underline" href="/login">Log in</Link></>}
        </p>
      </form>
      <BrandPanel />
    </div>
  );
}
