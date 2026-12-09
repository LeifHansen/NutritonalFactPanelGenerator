/**
 * The product's name as shown in the interface. One place, so the header, the sign-in pages and
 * the browser tab cannot drift apart.
 *
 * The approved logo reads "Nutritional Fact Panel Generator", set on two lines, so the name is
 * kept as those two lines for the header lockup.
 */
export const APP_NAME_LINES = ["Nutritional Fact", "Panel Generator"] as const;
export const APP_NAME = APP_NAME_LINES.join(" ");
