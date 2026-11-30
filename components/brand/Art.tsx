/* eslint-disable @next/next/no-img-element */
export type ArtName = "lemon" | "lemon-slice" | "cherries" | "blueberries" | "strawberry" | "leaf" | "can" | "bottle" | "measuring-cup" | "flask" | "label-sticker" | "starburst" | "scallop-badge";

/** Decorative illustration from public/design/assets (always hidden from assistive technology). */
export function Art({ name, className }: { name: ArtName; className?: string }) {
  return <img src={`/design/assets/${name}.svg`} alt="" aria-hidden className={className} />;
}
