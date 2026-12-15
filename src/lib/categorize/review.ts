// How often do people keep the AI's label? The eval (eval.ts) answers
// that on 60 merchants I labeled. This answers it on real use.
//
// A row the AI labeled starts as source AI. When you save it from the
// dashboard it becomes MANUAL, and the AI's guess stays in
// aiCategoryId. Same category as the guess = kept. Different = changed.
import { db } from "@/lib/db";

export type ReviewRow = {
  categoryId: string | null;
  categorySource: "MANUAL" | "AI" | "RULE";
  aiCategoryId: string | null;
};

export type AiReview = {
  waiting: number;  // AI-labeled, not looked at yet
  kept: number;     // you saved it with the AI's category
  changed: number;  // you picked something else (or cleared it)
  keptRate: number | null; // kept / (kept + changed); null until you review one
};

export function aiReview(rows: ReviewRow[]): AiReview {
  let waiting = 0, kept = 0, changed = 0;
  for (const r of rows) {
    if (r.aiCategoryId === null) continue; // the AI never touched it
    if (r.categorySource === "AI") waiting++;
    else if (r.categorySource === "MANUAL") {
      if (r.categoryId === r.aiCategoryId) kept++;
      else changed++;
    }
  }
  const reviewed = kept + changed;
  return { waiting, kept, changed, keptRate: reviewed ? kept / reviewed : null };
}

export async function getAiReview(userId: string): Promise<AiReview> {
  const rows = await db.expense.findMany({
    where: { userId, aiCategoryId: { not: null } },
    select: { categoryId: true, categorySource: true, aiCategoryId: true },
  });
  return aiReview(rows);
}
