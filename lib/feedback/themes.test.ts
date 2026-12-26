import { describe, expect, it } from "vitest";
import { themesOf, type ThemeInput } from "./themes";

const t = (rating: number, message: string | null, rest: Partial<ThemeInput> = {}) => themesOf({ rating, message, ...rest }).sort();

describe("themes from the quick ratings", () => {
  it("a low quick rating is a complaint even when the overall rating is good", () => {
    expect(t(4, null, { crispiness: 2 })).toEqual(["soggy"]);
    expect(t(5, null, { temperature: 1, packaging: 2 })).toEqual(["cold", "packaging"]);
    expect(t(4, null, { taste: 2, portion: 1 })).toEqual(["portion", "taste"]);
  });
  it("3 or more is not a complaint", () => {
    expect(t(4, null, { crispiness: 3, temperature: 5 })).toEqual([]);
    expect(t(1, null)).toEqual([]); // unhappy but says nothing about why
  });
});

describe("themes from comments (overall 3 or less)", () => {
  it("finds the words", () => {
    expect(t(2, "Fries were soggy and cold")).toEqual(["cold", "soggy"]);
    expect(t(1, "delivery was very late and the box was leaking")).toEqual(["late", "packaging"]);
    expect(t(2, "quantity is very less for the price")).toEqual(["portion"]);
    expect(t(3, "bland and too salty")).toEqual(["taste"]);
    expect(t(1, "found a hair in the momos")).toEqual(["quality"]);
    expect(t(2, "they forgot my dip")).toEqual(["wrong"]);
    expect(t(2, "forgot the dips, wrong item sent")).toEqual(["wrong"]);
    expect(t(3, "too expensive")).toEqual(["value"]);
    expect(t(3, "way too expensive, not worth it")).toEqual(["value"]);
  });

  it("understands a little Hindi", () => {
    expect(t(2, "khana thanda tha")).toEqual(["cold"]);
    expect(t(2, "kam quantity diya")).toEqual(["portion"]);
  });

  it("self-negated phrases are complaints", () => {
    expect(t(2, "chicken was not crispy")).toEqual(["soggy"]);
    expect(t(3, "no crunch at all")).toEqual(["soggy"]);
    expect(t(3, "it was not hot when it came")).toEqual(["cold"]);
    expect(t(2, "not tasty")).toEqual(["taste"]);
  });

  it("ignores a complaint word that is negated just before it", () => {
    expect(t(3, "not soggy at all but a bit cold")).toEqual(["cold"]);
    expect(t(3, "wasn't very soggy")).toEqual([]);
    expect(t(3, "never cold")).toEqual([]);
    expect(t(3, "not late")).toEqual([]);
    expect(t(3, "without any leaking")).toEqual([]);
  });

  it("a negator a clause earlier does not cancel the word", () => {
    expect(t(3, "no complaints, was cold")).toEqual(["cold"]);
    expect(t(2, "I don't know why, it was soggy")).toEqual(["soggy"]);
  });

  it("only reads comments on overall ratings of 3 or less", () => {
    expect(t(5, "a bit cold but loved it")).toEqual([]);
    expect(t(4, "soggy fries")).toEqual([]);
    expect(t(3, "soggy fries")).toEqual(["soggy"]);
  });

  it("quick ratings and words add up without repeating a theme", () => {
    expect(t(2, "soggy again", { crispiness: 1 })).toEqual(["soggy"]);
  });

  it("is not fooled by upper case", () => {
    expect(t(2, "COLD and SOGGY")).toEqual(["cold", "soggy"]);
  });
});
