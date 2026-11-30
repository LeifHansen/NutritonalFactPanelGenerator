"use client";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Info, OctagonAlert } from "lucide-react";
import {
  AnchorHTMLAttributes, ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes,
  useEffect, useId, useRef, useState,
} from "react";

/**
 * Fruit Stand Modern component library. Colors come from the tokens in app/globals.css.
 * Status is never shown by color alone: every tone carries text and, where useful, an icon.
 */
const cx = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(" ");

type Variant = "primary" | "secondary" | "ghost" | "danger";
const buttonClass = (variant: Variant, size: "sm" | "md" = "md", className?: string) =>
  cx(
    "inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-control)] font-medium transition-colors",
    "disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
    size === "md" ? "min-h-9 px-3.5 py-1.5 text-sm pointer-coarse:min-h-11" : "min-h-8 px-2.5 py-1 text-sm pointer-coarse:min-h-11",
    variant === "primary" && "bg-primary text-white shadow-[0_2px_0_0_var(--color-primary-strong)] hover:bg-primary-strong",
    variant === "secondary" && "border border-line-strong bg-surface text-ink hover:bg-canvas",
    variant === "ghost" && "text-muted hover:bg-canvas-deep hover:text-ink",
    variant === "danger" && "text-danger hover:bg-danger-soft",
    className,
  );

export function Button({ variant = "secondary", size, className, type = "button", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" }) {
  return <button type={type} {...p} className={buttonClass(variant, size, className)} />;
}

export function LinkButton({ href, variant = "secondary", size, className, ...p }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; variant?: Variant; size?: "sm" | "md" }) {
  return <Link href={href} {...p} className={buttonClass(variant, size, className)} />;
}

/** Controls fill their container unless the caller sets a width (avoids conflicting width utilities). */
const widthOf = (className?: string) => (className && /(^|\s)(w-|flex-1)/.test(className) ? "" : "w-full");
const controlClass =
  "rounded-[var(--radius-control)] border border-line-strong bg-surface px-2.5 py-1.5 text-sm text-ink placeholder:text-muted/80 pointer-coarse:min-h-11 " +
  "focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/40 aria-invalid:border-danger aria-invalid:ring-danger/30 disabled:bg-canvas";

export function Input({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cx(controlClass, widthOf(className), className)} />;
}

export function Select({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...p} className={cx(controlClass, widthOf(className), className)}>
      {children}
    </select>
  );
}

/** Wraps a control with a visible label, hint and (linked) error text. */
export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; className?: string }) {
  const id = useId();
  return (
    <label className={cx("block", className)}>
      <span className="mb-1 block text-xs font-semibold text-ink">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-muted">{hint}</span>}
      {error && <span id={`${id}-err`} role="alert" className="mt-1 flex items-center gap-1 text-xs text-danger"><OctagonAlert className="h-3.5 w-3.5" aria-hidden />{error}</span>}
    </label>
  );
}

export function Card({ title, actions, children, className, kicker }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; kicker?: ReactNode }) {
  return (
    <section className={cx("rounded-[var(--radius-panel)] border border-line bg-surface", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div>
            {kicker && <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">{kicker}</p>}
            <h2 className="font-display text-lg leading-tight text-ink">{title}</h2>
          </div>
          <div className="flex flex-wrap gap-2">{actions}</div>
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

type Tone = "slate" | "green" | "amber" | "red" | "teal";
export function Badge({ tone = "slate", children }: { tone?: Tone; children: ReactNode }) {
  const tones: Record<Tone, string> = {
    slate: "bg-canvas-deep text-ink",
    green: "bg-success-soft text-success",
    amber: "bg-warning-soft text-warning",
    red: "bg-danger-soft text-danger",
    teal: "bg-primary-soft text-primary",
  };
  return <span className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold", tones[tone])}>{children}</span>;
}

const ALERT = {
  info: { cls: "border-primary/30 bg-primary-soft text-primary-strong", Icon: Info },
  success: { cls: "border-success/30 bg-success-soft text-success", Icon: CheckCircle2 },
  warning: { cls: "border-warning/30 bg-warning-soft text-warning", Icon: AlertTriangle },
  danger: { cls: "border-danger/30 bg-danger-soft text-danger", Icon: OctagonAlert },
} as const;

export function Alert({ tone = "info", title, children, className, live }: { tone?: keyof typeof ALERT; title?: ReactNode; children?: ReactNode; className?: string; live?: boolean }) {
  const { cls, Icon } = ALERT[tone];
  return (
    <div role={live ? (tone === "danger" ? "alert" : "status") : undefined} className={cx("flex items-start gap-2 rounded-[var(--radius-control)] border p-3 text-sm", cls, className)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? "mt-0.5" : undefined}>{children}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ title, children, action, art }: { title: string; children?: ReactNode; action?: ReactNode; art?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-[var(--radius-panel)] border border-dashed border-line-strong bg-canvas px-4 py-8 text-center">
      {art}
      <p className="font-display text-lg text-ink">{title}</p>
      {children && <div className="max-w-md text-sm text-muted">{children}</div>}
      {action && <div className="mt-2 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("animate-pulse rounded bg-canvas-deep motion-reduce:animate-none", className)} />;
}

export function Loading({ label = "Loading…", lines = 3 }: { label?: string; lines?: number }) {
  return (
    <div role="status" className="space-y-2">
      <span className="sr-only">{label}</span>
      {Array.from({ length: lines }, (_, i) => <Skeleton key={i} className={cx("h-4", i % 2 ? "w-2/3" : "w-full")} />)}
    </div>
  );
}

export function Progress({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max ? Math.round((value / max) * 100) : 0;
  return (
    <div>
      <div className="h-2 overflow-hidden rounded-full bg-canvas-deep" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-valuetext={`${value} of ${max}`}>
        <div className="h-2 rounded-full bg-orchard" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Accessible tooltip: shown on hover and keyboard focus, dismissed with Escape. */
export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <span aria-describedby={id}>{children}</span>
      <span id={id} role="tooltip" className={cx("pointer-events-none absolute bottom-full left-1/2 z-20 mb-1 w-max max-w-56 -translate-x-1/2 rounded-md bg-ink px-2 py-1 text-xs text-white", open ? "block" : "hidden")}>{label}</span>
    </span>
  );
}

/** Modal dialog on the native <dialog> element (focus trap, Escape, focus restoration). */
export function Dialog({ open, onClose, title, children, actions }: { open: boolean; onClose: () => void; title: string; children: ReactNode; actions?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby={`${title}-dlg`} className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-[var(--radius-panel)] border border-line bg-surface p-0 text-ink backdrop:bg-ink/40">
      <div className="p-5">
        <h2 id={`${title}-dlg`} className="font-display text-xl">{title}</h2>
        <div className="mt-2 text-sm">{children}</div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">{actions ?? <Button onClick={onClose}>Close</Button>}</div>
      </div>
    </dialog>
  );
}

export { cx };
