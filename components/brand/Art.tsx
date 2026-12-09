/* eslint-disable @next/next/no-img-element */
import { ART_SIZES } from "./artSizes";

export type ArtName = keyof typeof ART_SIZES;

/**
 * An illustration from the approved brand sheet, with its background removed
 * (public/brand/art, built by scripts/brand-assets.mjs). Always decorative, so it is hidden from
 * assistive technology. The files are small raster crops: show them at half their pixel size or
 * less so they stay sharp on high-density screens.
 */
export function Art({ name, className }: { name: ArtName; className?: string }) {
  const { width, height } = ART_SIZES[name];
  return <img src={`/brand/art/${name}.webp`} width={width} height={height} alt="" aria-hidden decoding="async" className={className} />;
}

/** The clipboard-and-check mark (public/brand/mark.svg). Decorative: the name is always beside it. */
export function BrandMark({ className }: { className?: string }) {
  return <img src="/brand/mark.svg" width={64} height={64} alt="" aria-hidden className={className} />;
}
