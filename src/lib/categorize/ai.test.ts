import { describe, it, expect } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { buildPrompt, cleanLabels, claudeClassifier } from "./ai";

const CATS = ["Food", "Transport", "Subscriptions"];

describe("buildPrompt", () => {
  it("lists every category and merchant and allows unknown", () => {
    const p = buildPrompt(["chipotle", "lyft"], CATS);
    expect(p).toContain("Food, Transport, Subscriptions");
    expect(p).toContain("chipotle\nlyft");
    expect(p).toContain('"unknown"');
  });
});

describe("cleanLabels", () => {
  it("keeps valid answers and turns unknown or made-up categories into null", () => {
    const labels = cleanLabels(
      [
        { merchant: "chipotle", category: "Food" },
        { merchant: "lyft", category: "unknown" },
        { merchant: "netflix", category: "Streaming" }, // not in the list
      ],
      ["chipotle", "lyft", "netflix"],
      CATS,
    );
    expect([...labels]).toEqual([["chipotle", "Food"], ["lyft", null], ["netflix", null]]);
  });

  it("drops merchants we never asked about and keeps the first answer", () => {
    const labels = cleanLabels(
      [
        { merchant: "Chipotle ", category: "Food" }, // case and spaces don't matter
        { merchant: "chipotle", category: "Transport" },
        { merchant: "somewhere else", category: "Food" },
      ],
      ["chipotle"],
      CATS,
    );
    expect([...labels]).toEqual([["chipotle", "Food"]]);
  });
});

// A stand-in for the SDK client: records the request, returns a canned
// answer. No network, no key.
function fakeClient(answer: { stop_reason: string; parsed_output: unknown }) {
  const calls: Record<string, unknown>[] = [];
  const client = {
    messages: {
      parse: async (params: Record<string, unknown>) => {
        calls.push(params);
        return answer;
      },
    },
  } as unknown as Anthropic;
  return { client, calls };
}

describe("claudeClassifier", () => {
  it("sends merchant names only and returns cleaned labels", async () => {
    const { client, calls } = fakeClient({
      stop_reason: "end_turn",
      parsed_output: { labels: [{ merchant: "lyft", category: "Transport" }] },
    });
    const labels = await claudeClassifier(client, "test-model")(["lyft"], CATS);
    expect([...labels]).toEqual([["lyft", "Transport"]]);
    expect(calls[0].model).toBe("test-model");
    const content = (calls[0].messages as { content: string }[])[0].content;
    expect(content).toContain("lyft");
    expect(content).not.toMatch(/\$|\d+\.\d\d/); // no amounts
  });

  it("labels nothing when the answer was cut off or refused", async () => {
    for (const stop_reason of ["max_tokens", "refusal"]) {
      const { client } = fakeClient({ stop_reason, parsed_output: null });
      expect((await claudeClassifier(client, "m")(["lyft"], CATS)).size).toBe(0);
    }
  });
});
