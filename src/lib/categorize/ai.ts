// AI categorization for merchants that merchant memory has never seen.
//
// Order matters: merchant memory runs first and is free, exact, and
// learned from your own labels. The model only gets what's left, and
// only the merchant names: no amounts, dates or account details leave
// the app. It answers with one category per merchant from your list,
// or "unknown", and "unknown" stays uncategorized for you to label.
// A wrong guess never teaches merchant memory anything, because rules
// learn from MANUAL rows only (rules.ts).
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { db } from "@/lib/db";
import { normalizeMerchant } from "@/lib/merchant";

/** Merchant key -> category name, or null when the model isn't sure. */
export type Labels = Map<string, string | null>;
export type Classify = (merchants: string[], categoryNames: string[]) => Promise<Labels>;

export const BATCH = 50; // merchants per request
export const DEFAULT_MODEL = "claude-opus-5-5";

export function buildPrompt(merchants: string[], categoryNames: string[]): string {
  return [
    "Sort each merchant from a bank statement into one budget category.",
    `Categories: ${categoryNames.join(", ")}.`,
    'Answer "unknown" when the name alone doesn\'t tell you. A blank is better than a wrong guess.',
    "Merchants, one per line:",
    ...merchants,
  ].join("\n");
}

/**
 * Keep only answers for merchants we asked about, with a category from
 * the list. Anything else ("unknown", a made-up category, a merchant we
 * never sent) becomes null or is dropped. Pure, so it's tested directly.
 */
export function cleanLabels(
  raw: { merchant: string; category: string }[],
  merchants: string[],
  categoryNames: string[],
): Labels {
  const wanted = new Set(merchants);
  const allowed = new Set(categoryNames);
  const out: Labels = new Map();
  for (const { merchant, category } of raw) {
    const key = merchant.trim().toLowerCase();
    if (!wanted.has(key) || out.has(key)) continue;
    out.set(key, allowed.has(category) ? category : null);
  }
  return out;
}

/** The real classifier: one structured-output request per batch. */
export function claudeClassifier(
  client: Anthropic = new Anthropic(),
  model: string = process.env.TALLY_AI_MODEL ?? DEFAULT_MODEL,
): Classify {
  return async (merchants, categoryNames) => {
    const schema = z.object({
      labels: z.array(
        z.object({
          merchant: z.string(),
          category: z.enum(["unknown", ...categoryNames]),
        }),
      ),
    });
    const res = await client.messages.parse({
      model,
      max_tokens: 8000,
      // Sorting merchant names is easy; low effort keeps it fast and cheap.
      output_config: { effort: "low", format: zodOutputFormat(schema) },
      messages: [{ role: "user", content: buildPrompt(merchants, categoryNames) }],
    });
    // A refusal or a cut-off answer labels nothing. Those merchants stay
    // uncategorized, which is the same as "unknown".
    if (res.stop_reason !== "end_turn" || !res.parsed_output) return new Map();
    return cleanLabels(res.parsed_output.labels, merchants, categoryNames);
  };
}

export type AiResult = { categorized: number; remaining: number };

/** Categorize every still-uncategorized expense the model is sure about. */
export async function categorizeWithAI(userId: string, classify: Classify): Promise<AiResult> {
  const pending = await db.expense.findMany({
    where: { userId, categoryId: null },
    select: { id: true, merchant: true, description: true },
  });
  if (pending.length === 0) return { categorized: 0, remaining: 0 };

  const categories = await db.category.findMany({
    where: { OR: [{ userId: null }, { userId }] },
    select: { id: true, name: true },
  });
  const idByName = new Map(categories.map((c) => [c.name, c.id]));

  // One question per merchant, not per expense: ten Chipotle visits
  // are one line in the prompt.
  const idsByKey = new Map<string, string[]>();
  for (const e of pending) {
    const key = normalizeMerchant(e.merchant ?? e.description);
    if (key) idsByKey.set(key, [...(idsByKey.get(key) ?? []), e.id]);
  }

  const keys = [...idsByKey.keys()];
  const byCategory = new Map<string, string[]>();
  let categorized = 0;
  for (let i = 0; i < keys.length; i += BATCH) {
    const labels = await classify(keys.slice(i, i + BATCH), [...idByName.keys()]);
    for (const [key, name] of labels) {
      const categoryId = name ? idByName.get(name) : undefined;
      const ids = idsByKey.get(key);
      if (!categoryId || !ids) continue;
      byCategory.set(categoryId, [...(byCategory.get(categoryId) ?? []), ...ids]);
      categorized += ids.length;
    }
  }

  // categoryId: null in the WHERE, so a row you labeled by hand while the
  // request was out is never overwritten.
  await db.$transaction(
    [...byCategory].map(([categoryId, ids]) =>
      db.expense.updateMany({
        where: { id: { in: ids }, categoryId: null },
        data: { categoryId, categorySource: "AI", aiCategoryId: categoryId },
      }),
    ),
  );
  return { categorized, remaining: pending.length - categorized };
}
