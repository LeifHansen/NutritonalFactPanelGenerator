# Fruit Stand Modern: design system

Implementation of `public/design/UX-THEME.md` and `public/design/CODING-AGENT-PROMPT.md`.

## Tokens (`app/globals.css`)

| Token | Value | Use |
| --- | --- | --- |
| canvas | #FFF5DF | page background (vanilla cream) |
| canvas-deep | #F7E9C8 | hover, chips, skeletons |
| surface | #FFFFFF | cards, forms, label preview |
| ink | #202B35 | text |
| muted | #58616C | secondary text |
| line | #D9CDB5 | decorative dividers |
| line-strong | #8A7F69 | form control borders (3.9:1 on white) |
| primary | #244BA8 | blueberry: navigation, primary actions, focus ring |
| lemon | #FFD43B | Formulate tile, accents (ink text only) |
| cherry | #E63B35 | illustrations only, never text or errors |
| cherry-deep | #C62D28 | Validate tile background (white text 5.5:1) |
| orchard | #327848 | botanical accents, coverage bar |
| warning / danger / success (+ `-soft`) | #805000 / #A32626 / #2C6B40 | status, always paired with text and an icon |

Measured contrast (WCAG 2.2): ink on canvas 13.3, muted on canvas 5.8, white on primary 7.9, ink on lemon 10.1, white on cherry-deep 5.5, danger on white 7.3, warning on warning-soft 6.2. White on the brief's #E63B35 is only 4.2:1, so the Validate tile uses the darker cherry-deep, as the brief allows.

Typography: Fraunces (display serif) and Inter (UI), both OFL-1.1, self-hosted via `@fontsource-variable`. Tabular numerals in tables and summaries. Radius 8px for controls and 12px for panels.

## Components (`components/shared/ui.tsx`)

Button and LinkButton (primary, secondary, ghost, danger; 44px targets on touch), Input, Select, Field (label, hint, linked error), Card (display-serif title and optional kicker), Badge, Alert (info/success/warning/danger with icon and live region), EmptyState, Skeleton and Loading, Progress, Tooltip (hover and focus, Escape closes), Dialog (native `<dialog>`).

Shell (`components/shared/AppShell.tsx`): 64px header, 224px collapsible navigation that collapses to a rail (the preference is kept in this browser only), a mobile drawer, and a skip link. Brand pieces live in `components/brand`: Hero, WorkflowTiles, BrandPanel (sign-in pages), InDevelopment, the workflow icons and Art.

## Brand (approved concept sheet, December 2026)

The app is named **Nutritional Fact Panel Generator**, the name on the approved logo. The name is defined once in `lib/brand.ts`. Internal identifiers (package name, session cookie, database names) keep their old `bls` spelling on purpose, so nobody is signed out and nothing has to migrate.

| Piece | Where | Notes |
| --- | --- | --- |
| Clipboard mark | `public/brand/mark.svg` | Vector redraw of the approved mark. Used in the header and as the browser tab icon. |
| App icon | `public/brand/app-icon.svg` | The mark on the blue rounded square, for home screens. |
| Tab and home-screen icons | `app/icon.svg`, `app/favicon.ico`, `app/apple-icon.png` | Built from the two files above. |
| Workflow icons | `components/brand/icons.tsx` | Vector redraws: batch input, ingredient analysis, auto calculation, Nutrition Facts panel, export. |
| Illustrations | `public/brand/art/*.webp` | The approved raster art with its background removed, rendered through `Art`. |

The concept sheet crops in `public/design/assets` are the sources. They are small opaque rasters, so the logo and icons were redrawn as vectors and the illustrations were cut out. `node scripts/brand-assets.mjs` rebuilds every generated file; its outputs are committed, so a build never runs it.

Colors: the theme tokens above stay as they are, because they are contrast-checked and sit within a few points of the sheet's swatches. One token was added for the logo lockup only: navy `#0F2B5B` (12.8:1 on canvas).

Where the art appears: the beverage group in the dashboard hero and on the sign-in pages, the citrus can for an empty project list, the flask for an empty ingredient library, the berries for a project that was not found, the grapefruit beside the statement on a final export, and hops and the hemp leaf only inside the dashboard's "In development" card.

Left out on purpose:

- The State Compliance icon, because state-by-state rules are not built and an icon would promise them.
- The terpene drawings, which the sheet's own note calls decorative and not verified chemical structures.
- The hemp flower, which has no screen to sit on until that module exists.
- The raster logo, icon and palette crops, which the vector files and tokens replace.

All brand art is decorative: empty alt text and hidden from assistive technology. The illustrations are sized for display at up to about half their pixel size.

## Rules that stay fixed

- The Nutrition Facts label is rendered by `lib/exports/nutritionFactsSvg.ts` in black on white and never uses theme tokens or fonts.
- Status is never shown by color alone.
- Decorative red is never an error signal.
- Print hides app chrome (`.app-chrome`, `.no-print`).
- Motion is minimal and turned off for `prefers-reduced-motion`.
