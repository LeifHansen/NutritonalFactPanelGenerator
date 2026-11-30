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

Shell (`components/shared/AppShell.tsx`): 64px header, 224px collapsible navigation that collapses to a rail (the preference is kept in this browser only), a mobile drawer, and a skip link. Brand pieces live in `components/brand`: Hero, WorkflowTiles and Art.

## Illustrations (`public/design/assets`)

Original flat SVGs: lemon, lemon slice, cherries, blueberries, strawberry, leaf, can, bottle, measuring cup, flask, label sticker, starburst and scalloped badge. They are decorative and always rendered with empty alt text.

## Rules that stay fixed

- The Nutrition Facts label is rendered by `lib/exports/nutritionFactsSvg.ts` in black on white and never uses theme tokens or fonts.
- Status is never shown by color alone.
- Decorative red is never an error signal.
- Print hides app chrome (`.app-chrome`, `.no-print`).
- Motion is minimal and turned off for `prefers-reduced-motion`.
