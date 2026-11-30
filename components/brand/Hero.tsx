import Link from "next/link";
import { Art } from "@/components/brand/Art";
import { Download, FlaskConical, ScanSearch } from "lucide-react";

/** Retro crate-label hero. Decorative art is hidden from assistive technology. */
export function Hero({ children }: { children?: React.ReactNode }) {
  return (
    <section aria-labelledby="hero-title" className="halftone relative overflow-hidden rounded-[var(--radius-panel)] bg-primary p-2 text-canvas sm:p-3">
      <div className="relative rounded-[8px] border-2 border-lemon px-5 py-7 sm:px-8 sm:py-10">
        <div className="relative z-10 max-w-xl">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-lemon">Fresh from the formula</p>
          <h1 id="hero-title" className="font-display mt-2 text-4xl leading-[1.05] sm:text-5xl">Good things are brewing.</h1>
          <p className="mt-3 max-w-md text-base text-canvas/90">Turn a batch sheet into a Nutrition Facts label you can trace back to every ingredient.</p>
          {children && <div className="mt-5 flex flex-wrap gap-2">{children}</div>}
          <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.18em] text-lemon sm:text-xs sm:tracking-[0.3em]">Formulate • Validate • Label</p>
        </div>
        <div aria-hidden className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 sm:block md:right-8">
          <div className="relative h-44 w-56 md:h-52 md:w-72">
            <Art name="lemon-slice" className="absolute right-16 top-0 h-36 w-36 md:h-44 md:w-44" />
            <Art name="cherries" className="absolute bottom-0 right-0 h-28 w-28 md:h-32 md:w-32" />
            <Art name="leaf" className="absolute bottom-6 left-0 h-10 w-16 -rotate-12" />
          </div>
        </div>
      </div>
    </section>
  );
}

const TILES = [
  { href: "/formulations/new", title: "Formulate", body: "Start a new batch or import a batch sheet.", Icon: FlaskConical, cls: "bg-lemon text-ink", sub: "text-ink/80" },
  { href: "/formulations?stage=review", title: "Validate", body: "Check data coverage, rounding and open issues.", Icon: ScanSearch, cls: "bg-cherry-deep text-white", sub: "text-white/90" },
  { href: "/formulations?stage=export", title: "Export", body: "Download label artwork and the calculation report.", Icon: Download, cls: "bg-primary text-white", sub: "text-white/90" },
] as const;

export function WorkflowTiles() {
  return (
    <nav aria-label="Workflow" className="grid gap-3 sm:grid-cols-3">
      {TILES.map(({ href, title, body, Icon, cls, sub }) => (
        <Link key={title} href={href} className={`group flex min-h-28 items-start gap-3 rounded-[var(--radius-panel)] border-2 border-ink p-4 shadow-[4px_4px_0_0_var(--color-ink)] transition-transform hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${cls}`}>
          <span className="rounded-full border-2 border-current p-2"><Icon className="h-6 w-6" aria-hidden /></span>
          <span>
            <span className="font-display block text-2xl leading-tight">{title}</span>
            <span className={`mt-0.5 block text-sm ${sub}`}>{body}</span>
          </span>
        </Link>
      ))}
    </nav>
  );
}
