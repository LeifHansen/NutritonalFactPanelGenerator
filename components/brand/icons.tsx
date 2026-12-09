import type { ReactNode } from "react";

/**
 * Workflow icons from the approved brand sheet, redrawn as vectors (the sheet's own icons are
 * 100 px raster crops). Two-tone: navy outlines with one accent colour each. They are decorative
 * and always sit next to a text label, so they are hidden from assistive technology.
 *
 * The sheet's "State Compliance" pin is left out: state rule sets are not built, and an icon for
 * them would suggest otherwise. The panel icon is abstract on purpose and carries no label text;
 * real Nutrition Facts panels are drawn by lib/exports/nutritionFactsSvg.ts.
 */
const NAVY = "#0F2B5B";
const BLUE = "#3E6FB8";
const YELLOW = "#FAC32A";
const RED = "#F04A38";
const GREEN = "#3F9A4A";
const GREEN_DEEP = "#0F5A2E";

type IconProps = { className?: string };

function Icon({ className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" stroke={NAVY} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
      {children}
    </svg>
  );
}

/** A batch sheet on a clipboard with a plus: bring a batch in. */
export function BatchInputIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <rect x="6.5" y="11" width="35" height="30" rx="6" fill="#fff" />
      <circle cx="24" cy="6.6" r="2.6" fill="#fff" strokeWidth={2.6} />
      <rect x="16.5" y="7.6" width="15" height="7.4" rx="2.6" fill="#fff" />
      <path d="M13.5 25h8M13.5 32h8" />
      <path d="M31.5 22.5v12M25.5 28.5h12" stroke={RED} strokeWidth={4} />
    </Icon>
  );
}

/** A flask with a leaf: what is in each ingredient. */
export function IngredientAnalysisIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M19 6v12L8.6 36.2a3.6 3.6 0 0 0 3.1 5.3h20.6a3.6 3.6 0 0 0 3.1-5.3L25 18V6z" fill="#fff" stroke="none" />
      <path d="M13.8 27.3h16.4l5.2 8.9a3.6 3.6 0 0 1-3.1 5.3H11.7a3.6 3.6 0 0 1-3.1-5.3z" fill={YELLOW} stroke="none" />
      <circle cx="17" cy="35" r="1.5" fill="#fff" stroke="none" />
      <circle cx="21.5" cy="31.2" r="1" fill="#fff" stroke="none" />
      <path d="M19 6v12L8.6 36.2a3.6 3.6 0 0 0 3.1 5.3h20.6a3.6 3.6 0 0 0 3.1-5.3L25 18V6M16.5 6h11" />
      <path d="M29 43.5c-.4-9 5-14.8 15-15 .4 9-5 14.8-15 15z" fill={GREEN} stroke={GREEN_DEEP} strokeWidth={2.4} />
      <path d="M31.5 41c2.2-3.8 5-6.6 8.5-8.6" stroke={GREEN_DEEP} strokeWidth={1.8} />
    </Icon>
  );
}

/** A calculator: the numbers are worked out for you. */
export function AutoCalculationIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <rect x="9.5" y="5" width="29" height="38" rx="5.5" fill="#fff" />
      <rect x="15" y="10.5" width="18" height="7" rx="1.8" fill={BLUE} stroke="none" />
      {[23, 31.5].map((y) => [15, 21.8, 28.6].map((x) => <rect key={`${x}-${y}`} x={x} y={y} width="4.6" height="5" rx="1.2" fill={NAVY} stroke="none" />))}
    </Icon>
  );
}

/** An abstract label panel: a heavy heading, a thick rule and rows. Not a real Nutrition Facts panel. */
export function LabelPanelIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <rect x="6" y="7" width="36" height="34" rx="4.5" fill="#fff" />
      <path d="M12 15.5h17" strokeWidth={4.4} />
      <path d="M12 23h24" strokeWidth={3.4} strokeLinecap="butt" />
      <path d="M12 29.5h24M12 35h24" strokeWidth={1.8} strokeLinecap="butt" />
    </Icon>
  );
}

/** An arrow into a tray: take the label and the report with you. */
export function ExportIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M16 19h-3.5a4.5 4.5 0 0 0-4.5 4.5V36a4.5 4.5 0 0 0 4.5 4.5h23A4.5 4.5 0 0 0 40 36V23.5a4.5 4.5 0 0 0-4.5-4.5H32" fill="#fff" />
      <path d="M24 5.5V30M16.5 23l7.5 7.5 7.5-7.5" stroke={BLUE} strokeWidth={3.4} />
    </Icon>
  );
}
