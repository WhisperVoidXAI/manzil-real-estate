import { describe, expect, it } from "vitest";
import { qs as qsFor } from "./api";
import { initials, mortgage, shortPrice } from "./utils";

describe("formatting helpers", () => {
  it("abbreviates prices for map pins", () => {
    expect(shortPrice(650)).toBe("650");
    expect(shortPrice(185_000)).toBe("185k");
    expect(shortPrice(1_250_000)).toBe("1.3M");
    expect(shortPrice(2_000_000)).toBe("2M");
  });

  it("builds initials", () => {
    expect(initials("Omar Khalil")).toBe("OK");
    expect(initials("Lina")).toBe("L");
  });
});

describe("mortgage calculator", () => {
  it("matches the annuity formula", () => {
    expect(mortgage(100_000, 6, 25)).toBeCloseTo(644.3, 1);
    expect(mortgage(120_000, 0, 10)).toBe(1000);
    expect(mortgage(0, 5, 20)).toBe(0);
  });
});

describe("query strings", () => {
  it("repeats arrays and skips empty values", () => {
    expect(qsFor({ q: "villa", amenities: ["pool", "garden"], district: "", page: 2, x: null })).toBe("?q=villa&amenities=pool&amenities=garden&page=2");
    expect(qsFor({})).toBe("");
  });
});
