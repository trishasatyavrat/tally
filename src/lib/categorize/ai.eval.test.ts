// The live eval: real model, real cost (one request, about 60 short
// merchant names). Never runs as part of `npm test`; only with
// RUN_AI_EVAL=1 and a key, via `npm run eval:ai`.
import { describe, it } from "vitest";
import { claudeClassifier } from "./ai";
import { runEval } from "./eval";

const live = process.env.RUN_AI_EVAL === "1" && Boolean(process.env.ANTHROPIC_API_KEY);

describe.skipIf(!live)("AI categorizer, live", () => {
  it("prints coverage and precision on the labeled set", async () => {
    const s = await runEval(claudeClassifier());
    const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
    console.log(
      `model ${process.env.TALLY_AI_MODEL ?? "claude-opus-5-5"}: ` +
        `answered ${s.answered}/${s.total} (coverage ${pct(s.coverage)}), ` +
        `right ${s.correct}/${s.answered} (precision ${pct(s.precision)})`,
    );
    for (const m of s.misses) console.log(`  ${m.merchant}: expected ${m.expected}, got ${m.got ?? "unknown"}`);
  }, 120_000);
});
