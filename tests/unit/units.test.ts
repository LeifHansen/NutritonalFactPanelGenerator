import { describe, expect, it } from "vitest";
import { convert, parseUnit, toGrams, toMl, UnitError, specificGravityToDensity } from "@/lib/units";

describe("units", () => {
  it("converts exact US customary units", () => {
    expect(toMl(1, "fl_oz_us").toString()).toBe("29.5735295625");
    expect(toMl(1, "gal_us").toString()).toBe("3785.411784");
    expect(convert(128, "fl_oz_us", "gal_us").toString()).toBe("1");
    expect(toGrams(1, "lb").toString()).toBe("453.59237");
    expect(convert(16, "oz", "lb").toString()).toBe("1");
  });
  it("never conflates mass ounces with fluid ounces", () => {
    expect(parseUnit("oz")).toBeNull();
    expect(parseUnit("fl oz")).toBe("fl_oz_us");
    expect(() => toGrams(12, "fl_oz_us")).toThrow(UnitError);
  });
  it("rejects imperial units", () => {
    expect(parseUnit("imp gal")).toBeNull();
  });
  it("requires density for volume↔mass", () => {
    expect(() => toGrams(1, "L")).toThrow(/density/);
    expect(toGrams(1, "L", "1.33").toString()).toBe("1330");
    expect(toMl(1330, "g", "1.33").toString()).toBe("1000");
  });
  it("requires explicit water reference for specific gravity", () => {
    expect(specificGravityToDensity("1.05", "0.998203").toString()).toBe("1.04811315");
  });
});
