import { describe, it, expect } from "vitest";
import { CATEGORIES, LABELED, expectedLabels, scoreLabels, runEval } from "./eval";

describe("the labeled set", () => {
  it("has one key per merchant and only known categories", () => {
    // If two descriptions normalized to the same key, one label would
    // silently overwrite the other.
    expect(expectedLabels().size).toBe(LABELED.length);
    for (const [, c] of LABELED) expect(CATEGORIES).toContain(c);
  });
});

describe("scoreLabels", () => {
  const expected = new Map([["a", "Food"], ["b", "Gas"], ["c", "Fun"], ["d", "Rent"]]);

  it("separates coverage from precision", () => {
    const s = scoreLabels(expected, new Map([["a", "Food"], ["b", "Fun"], ["c", null]]));
    expect(s).toMatchObject({ total: 4, answered: 2, correct: 1, coverage: 0.5, precision: 0.5 });
    expect(s.misses.map((m) => m.merchant)).toEqual(["b", "c", "d"]);
  });

  it("scores a perfect run and an empty one", () => {
    expect(scoreLabels(expected, new Map(expected)).precision).toBe(1);
    expect(scoreLabels(expected, new Map())).toMatchObject({ coverage: 0, precision: 0 });
  });
});

describe("runEval", () => {
  it("asks once with every merchant and the category list", async () => {
    let calls = 0;
    const s = await runEval(async (merchants, cats) => {
      calls++;
      expect(cats).toEqual(CATEGORIES);
      return new Map(merchants.map((m) => [m, expectedLabels().get(m)!]));
    });
    expect(calls).toBe(1);
    expect(s.correct).toBe(LABELED.length);
  });
});
