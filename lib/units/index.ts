import { D, Dec, DecInput, dec } from "../decimal";

/**
 * Unit system. Exact conversion constants (US customary, NIST Handbook 44 / SP 811).
 * US fluid ounce and avoirdupois ounce are DIFFERENT unit kinds and can never be mixed.
 * Imperial volume units are intentionally not supported; they are rejected rather than
 * silently treated as US units.
 */
export type MassUnit = "mg" | "g" | "kg" | "oz" | "lb";
export type VolumeUnit = "mL" | "L" | "fl_oz_us" | "gal_us" | "qt_us" | "pt_us";
export type Unit = MassUnit | VolumeUnit;

const GRAMS_PER: Record<MassUnit, Dec> = {
  mg: dec("0.001"),
  g: dec(1),
  kg: dec(1000),
  oz: dec("28.349523125"), // avoirdupois ounce, exact
  lb: dec("453.59237"), // avoirdupois pound, exact
};

const ML_PER: Record<VolumeUnit, Dec> = {
  mL: dec(1),
  L: dec(1000),
  fl_oz_us: dec("29.5735295625"), // exact: 1/128 US gal
  pt_us: dec("473.176473"),
  qt_us: dec("946.352946"),
  gal_us: dec("3785.411784"), // exact: 231 in^3
};

export const MASS_UNITS = Object.keys(GRAMS_PER) as MassUnit[];
export const VOLUME_UNITS = Object.keys(ML_PER) as VolumeUnit[];

export const isMassUnit = (u: string): u is MassUnit => u in GRAMS_PER;
export const isVolumeUnit = (u: string): u is VolumeUnit => u in ML_PER;

/** Aliases accepted from imported batch sheets. Anything else must be mapped by a user. */
const ALIASES: Record<string, Unit> = {
  mg: "mg", milligram: "mg", milligrams: "mg",
  g: "g", gram: "g", grams: "g", gm: "g",
  kg: "kg", kgs: "kg", kilogram: "kg", kilograms: "kg",
  lb: "lb", lbs: "lb", pound: "lb", pounds: "lb", "#": "lb",
  "oz wt": "oz", "oz (wt)": "oz", "ounce (mass)": "oz",
  ml: "mL", milliliter: "mL", milliliters: "mL", millilitre: "mL",
  l: "L", liter: "L", liters: "L", litre: "L", litres: "L",
  "fl oz": "fl_oz_us", "fl. oz": "fl_oz_us", "fl. oz.": "fl_oz_us", floz: "fl_oz_us", "us fl oz": "fl_oz_us",
  gal: "gal_us", gallon: "gal_us", gallons: "gal_us", "us gal": "gal_us",
  qt: "qt_us", quart: "qt_us", quarts: "qt_us",
  pt: "pt_us", pint: "pt_us", pints: "pt_us",
};

/**
 * Bare "oz" is ambiguous (mass vs fluid) and is deliberately NOT in the alias table.
 * Returns null when the unit cannot be identified unambiguously.
 */
export function parseUnit(raw: string): Unit | null {
  const k = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (k === "oz" || k === "ounce" || k === "ounces") return null;
  if (/imp/.test(k)) return null;
  return ALIASES[k] ?? null;
}

export class UnitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnitError";
  }
}

export function toGrams(value: DecInput, unit: Unit, densityGPerMl?: DecInput): Dec {
  if (isMassUnit(unit)) return dec(value).mul(GRAMS_PER[unit]);
  if (densityGPerMl === undefined || densityGPerMl === null)
    throw new UnitError(`Cannot convert ${unit} to mass without a density.`);
  const d = dec(densityGPerMl);
  if (d.lte(0)) throw new UnitError("Density must be greater than zero.");
  return toMl(value, unit).mul(d);
}

export function toMl(value: DecInput, unit: Unit, densityGPerMl?: DecInput): Dec {
  if (isVolumeUnit(unit)) return dec(value).mul(ML_PER[unit]);
  if (densityGPerMl === undefined || densityGPerMl === null)
    throw new UnitError(`Cannot convert ${unit} to volume without a density.`);
  const d = dec(densityGPerMl);
  if (d.lte(0)) throw new UnitError("Density must be greater than zero.");
  return toGrams(value, unit).div(d);
}

export function convert(value: DecInput, from: Unit, to: Unit, densityGPerMl?: DecInput): Dec {
  if (isMassUnit(to)) return toGrams(value, from, densityGPerMl).div(GRAMS_PER[to]);
  return toMl(value, from, densityGPerMl).div(ML_PER[to]);
}

/**
 * Specific gravity to density. The reference water density depends on the reference
 * temperature stated on the supplier document (e.g. 0.999972 g/mL at 4 °C, 0.998203 g/mL
 * at 20 °C), so it must be supplied explicitly; there is no silent default.
 */
export function specificGravityToDensity(sg: DecInput, waterDensityGPerMl: DecInput): Dec {
  return dec(sg).mul(waterDensityGPerMl);
}

export { D };
