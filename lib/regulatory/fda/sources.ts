/**
 * Regulatory source registry for the FDA_CONVENTIONAL_FOOD module.
 *
 * `binding: true` means codified regulation (21 CFR). `binding: false` means FDA guidance,
 * which is nonbinding. Every rule in this module points to one of these ids.
 *
 * reviewStatus:
 *  - "implemented_unreviewed": encoded by the developer from the cited text; needs a
 *    qualified regulatory reviewer to sign off before commercial use.
 *  - "needs_verification": the developer is not certain the encoded value matches the
 *    current text; MUST be verified against eCFR before the ruleset is published.
 */
export interface RegulatorySource {
  id: string;
  citation: string;
  title: string;
  url: string;
  binding: boolean;
}

export const FDA_SOURCES = {
  "21CFR101.9": {
    id: "21CFR101.9",
    citation: "21 CFR 101.9",
    title: "Nutrition labeling of food",
    url: "https://www.ecfr.gov/current/title-21/chapter-I/subchapter-B/part-101/subpart-A/section-101.9",
    binding: true,
  },
  "21CFR101.12": {
    id: "21CFR101.12",
    citation: "21 CFR 101.12",
    title: "Reference amounts customarily consumed per eating occasion",
    url: "https://www.ecfr.gov/current/title-21/chapter-I/subchapter-B/part-101/subpart-A/section-101.12",
    binding: true,
  },
  "21CFR101.4": {
    id: "21CFR101.4",
    citation: "21 CFR 101.4",
    title: "Food; designation of ingredients",
    url: "https://www.ecfr.gov/current/title-21/chapter-I/subchapter-B/part-101/subpart-A/section-101.4",
    binding: true,
  },
  FDA_ALLULOSE_GUIDANCE: {
    id: "FDA_ALLULOSE_GUIDANCE",
    citation: "FDA Guidance for Industry: The Declaration of Allulose and Calories from Allulose on Nutrition and Supplement Facts Labels (Oct 2020)",
    title: "Allulose declaration guidance",
    url: "https://www.fda.gov/regulatory-information/search-fda-guidance-documents/guidance-industry-declaration-allulose-and-calories-allulose-nutrition-and-supplement-facts-labels",
    binding: false,
  },
} as const satisfies Record<string, RegulatorySource>;

export type FdaSourceId = keyof typeof FDA_SOURCES;
export type ReviewStatus = "implemented_unreviewed" | "needs_verification" | "reviewed";

export const FDA_RULESET_VERSION = "fda-conventional-2026.11-draft.1";
