"use client";
import { BrandMark } from "@/components/brand/Art";
import { APP_NAME, APP_NAME_LINES } from "@/lib/brand";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Citrus, CreditCard, FlaskConical, LayoutDashboard, Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { isPublicPath } from "@/lib/routes";
import { AccountMenu } from "./AccountMenu";
import { cx } from "./ui";

const LINKS = [
  { href: "/", label: "Dashboard", Icon: LayoutDashboard },
  { href: "/formulations", label: "Projects", Icon: FlaskConical },
  { href: "/ingredients", label: "Ingredients", Icon: Citrus },
  { href: "/billing", label: "Billing", Icon: CreditCard },
];
const COLLAPSE_KEY = "bls.nav.collapsed";

/** The approved horizontal lockup: the clipboard mark with the name on two lines beside it. */
function Wordmark() {
  return (
    <Link href="/" aria-label={APP_NAME} className="flex items-center gap-2 rounded-md">
      <BrandMark className="h-9 w-9 shrink-0 sm:h-10 sm:w-10" />
      <span aria-hidden className="text-[13px] font-extrabold leading-[1.08] tracking-[-0.01em] text-navy sm:text-[15px]">
        {APP_NAME_LINES.map((line) => <span key={line} className="block whitespace-nowrap">{line}</span>)}
      </span>
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      /* storage unavailable: keep default */
    }
  }, []);
  useEffect(() => setDrawer(false), [path]);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
    } catch {
      /* ignore */
    }
  };

  if (isPublicPath(path)) {
    return (
      <div className="min-h-screen">
        <header className="app-chrome flex h-16 items-center px-4"><Wordmark /></header>
        <main id="main" className="px-4 py-8">{children}</main>
      </div>
    );
  }

  const nav = (compact: boolean) => (
    <ul className="space-y-1">
      {LINKS.map(({ href, label, Icon }) => {
        const active = href === "/" ? path === "/" : path.startsWith(href);
        return (
          <li key={href}>
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
              title={compact ? label : undefined}
              className={cx(
                "flex min-h-10 items-center gap-3 rounded-[var(--radius-control)] px-3 text-sm font-medium",
                active ? "bg-primary text-white" : "text-ink hover:bg-canvas-deep",
                compact && "justify-center px-0",
              )}
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden />
              <span className={compact ? "sr-only" : undefined}>{label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="min-h-screen">
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="app-chrome sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-canvas/95 px-4 backdrop-blur-sm">
        <button type="button" className="rounded-md p-2 hover:bg-canvas-deep lg:hidden" aria-label="Open navigation" aria-expanded={drawer} aria-controls="mobile-nav" onClick={() => setDrawer(true)}>
          <Menu className="h-5 w-5" aria-hidden />
        </button>
        <Wordmark />
        <AccountMenu />
      </header>

      {drawer && (
        <div className="app-chrome fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <button type="button" className="absolute inset-0 bg-ink/40" aria-label="Close navigation" onClick={() => setDrawer(false)} />
          <nav id="mobile-nav" className="relative h-full w-64 bg-surface p-3 shadow-xl" onKeyDown={(e) => e.key === "Escape" && setDrawer(false)}>
            <div className="mb-3 flex justify-end">
              <button type="button" autoFocus className="rounded-md p-2 hover:bg-canvas-deep" aria-label="Close navigation" onClick={() => setDrawer(false)}><X className="h-5 w-5" aria-hidden /></button>
            </div>
            {nav(false)}
          </nav>
        </div>
      )}

      <div className="flex">
        <nav aria-label="Main" className={cx("app-chrome sticky top-16 hidden h-[calc(100vh-4rem)] shrink-0 flex-col justify-between border-r border-line bg-canvas p-3 lg:flex", collapsed ? "w-16" : "w-56")}>
          {nav(collapsed)}
          <button type="button" onClick={toggle} aria-label={collapsed ? "Expand navigation" : "Collapse navigation"} aria-expanded={!collapsed} className={cx("flex min-h-10 items-center gap-2 rounded-md px-3 text-sm text-muted hover:bg-canvas-deep hover:text-ink", collapsed && "justify-center px-0")}>
            {collapsed ? <PanelLeftOpen className="h-5 w-5" aria-hidden /> : <><PanelLeftClose className="h-5 w-5" aria-hidden />Collapse</>}
          </button>
        </nav>
        <div className="min-w-0 flex-1">
          <main id="main" className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">{children}</main>
          <footer className="app-chrome mx-auto max-w-[1440px] px-4 pb-8 text-xs text-muted sm:px-6">
            Generated labels are not FDA-approved or guaranteed compliant. Results depend on the ingredient data you provide and should be reviewed by a qualified professional.
          </footer>
        </div>
      </div>
    </div>
  );
}
