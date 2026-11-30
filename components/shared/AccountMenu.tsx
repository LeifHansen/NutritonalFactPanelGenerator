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
    <div className="ml-auto flex items-center gap-2 text-sm">
      <span className="text-slate-600"><span className="font-medium text-slate-900">{me.organization.name}</span> · {me.user.name || me.user.email} ({me.role})</span>
      <Button variant="ghost" onClick={() => void logOut()}>Log out</Button>
    </div>
  );
}
