// Integration test: real Postgres, a fake classifier. Skipped when there
// is no DATABASE_URL. Uses its own user so it never touches demo data.
import { describe, it, expect, afterAll } from "vitest";
import { db } from "@/lib/db";
import { importRows } from "@/lib/import";
import { fingerprint } from "@/lib/csv";
import { categorizeWithAI, type Classify } from "./ai";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("categorizeWithAI (database)", () => {
  const email = `ai-test-${Date.now()}@tally.local`;
  const day = new Date(2026, 8, 3);
  const row = (description: string, cents: number) =>
    ({ date: day, description, amountCents: cents, fingerprint: fingerprint(day, cents, `${email} ${description}`) });
  let userId = "";

  afterAll(async () => {
    if (!userId) return;
    await db.expense.deleteMany({ where: { userId } });
    await db.user.delete({ where: { id: userId } });
  });

  it("labels what the model is sure of, once per merchant, and leaves the rest", async () => {
    userId = (await db.user.create({ data: { email, name: "AI test" } })).id;
    await importRows(userId, [
      row("LYFT *RIDE 1234", 1520),
      row("LYFT *RIDE 5678", 980),
      row("SQ *MYSTERY SHOP", 700),
    ]);

    const asked: string[][] = [];
    const fake: Classify = async (merchants) => {
      asked.push(merchants);
      return new Map([["lyft ride", "Transport"], ["mystery shop", null]]);
    };
    expect(await categorizeWithAI(userId, fake)).toEqual({ categorized: 2, remaining: 1 });

    // Two Lyft rides, one question.
    expect(asked).toEqual([["lyft ride", "mystery shop"]]);

    const rows = await db.expense.findMany({
      where: { userId },
      select: { description: true, categoryId: true, categorySource: true, aiCategoryId: true },
      orderBy: { description: "asc" },
    });
    expect(rows.map((r) => [r.categoryId, r.categorySource])).toEqual([
      ["cat_transport", "AI"],
      ["cat_transport", "AI"],
      [null, "MANUAL"], // "unknown" stays uncategorized
    ]);
    // The guess is remembered, so a later review can be scored.
    expect(rows.map((r) => r.aiCategoryId)).toEqual(["cat_transport", "cat_transport", null]);
  });

  it("does nothing when there is nothing left to label", async () => {
    await db.expense.updateMany({ where: { userId, categoryId: null }, data: { categoryId: "cat_misc" } });
    const fake: Classify = async () => { throw new Error("should not be called"); };
    expect(await categorizeWithAI(userId, fake)).toEqual({ categorized: 0, remaining: 0 });
  });
});
