"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "./ui";

const LINKS = [
  { href: "/", label: "Dashboard" },
  { href: "/formulations", label: "Formulations" },
  { href: "/ingredients", label: "Ingredients" },
];

export function MainNav() {
  const path = usePathname();
  return (
    <nav className="flex gap-1">
      {LINKS.map((l) => {
        const active = l.href === "/" ? path === "/" : path.startsWith(l.href);
        return (
          <Link key={l.href} href={l.href} className={cx("rounded-md px-2.5 py-1 text-sm", active ? "bg-slate-100 font-medium text-slate-900" : "text-slate-600 hover:text-slate-900")}>
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
