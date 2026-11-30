"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { logOut } from "@/lib/formulation/api";
import { Button } from "./ui";

type Me = { user: { email: string; name: string | null }; organization: { name: string }; role: string };

export function AccountMenu() {
  const path = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    if (path === "/login" || path === "/signup") return setMe(null);
    fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)).then((d) => setMe(d?.ok ? d : null)).catch(() => setMe(null));
  }, [path]);
  if (!me) return null;
  return (
    <div className="ml-auto flex min-w-0 items-center gap-2 text-sm">
      <span className="hidden min-w-0 truncate text-muted md:inline"><span className="font-semibold text-ink">{me.organization.name}</span> · {me.user.name || me.user.email} <span className="capitalize">({me.role})</span></span>
      <Button variant="ghost" size="sm" className="whitespace-nowrap" onClick={() => void logOut()}>Log out</Button>
    </div>
  );
}
