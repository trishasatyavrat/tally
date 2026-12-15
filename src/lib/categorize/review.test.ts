import { describe, it, expect } from "vitest";
import { aiReview, type ReviewRow } from "./review";

const row = (
  categorySource: ReviewRow["categorySource"],
  categoryId: string | null,
  aiCategoryId: string | null,
): ReviewRow => ({ categorySource, categoryId, aiCategoryId });

describe("aiReview", () => {
  it("splits AI rows into waiting, kept and changed", () => {
    const r = aiReview([
      row("AI", "cat_food", "cat_food"),          // not reviewed yet
      row("MANUAL", "cat_food", "cat_food"),      // saved as is: kept
      row("MANUAL", "cat_transport", "cat_food"), // you changed it
      row("MANUAL", null, "cat_gas"),             // you cleared it: changed
    ]);
    expect(r).toEqual({ waiting: 1, kept: 1, changed: 2, keptRate: 1 / 3 });
  });

  it("ignores rows the AI never labeled", () => {
    const r = aiReview([row("MANUAL", "cat_food", null), row("RULE", "cat_gas", null)]);
    expect(r).toEqual({ waiting: 0, kept: 0, changed: 0, keptRate: null });
  });

  it("has no rate until something is reviewed", () => {
    expect(aiReview([row("AI", "cat_fun", "cat_fun")]).keptRate).toBeNull();
  });
});
