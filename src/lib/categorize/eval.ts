// Accuracy eval for the AI categorizer.
//
// 60 real-looking bank descriptions with the category a person would
// pick. Two numbers matter, and they pull against each other:
//   coverage:  how many merchants the model answered (not "unknown")
//   precision: how many of those answers were right
// A model that guesses everything has high coverage and lower
// precision. For a budget app a wrong label is worse than a blank, so
// precision is the one to protect.
import { normalizeMerchant } from "@/lib/merchant";
import type { Classify, Labels } from "./ai";

export const CATEGORIES = ["Food", "Delivery", "Transport", "Gas", "Rent", "Subscriptions", "Fun", "Misc"];

export const LABELED: [description: string, category: string][] = [
  ["CHIPOTLE 0231 IRVINE CA", "Food"],
  ["SQ *BLUE BOTTLE COFFEE", "Food"],
  ["STARBUCKS STORE 12345", "Food"],
  ["TRADER JOE'S #123 IRVINE CA", "Food"],
  ["IN-N-OUT BURGER #45", "Food"],
  ["PANERA BREAD #601234", "Food"],
  ["TST* HABANA CUBA", "Food"],
  ["SPROUTS FARMERS MKT #12", "Food"],
  ["RALPHS #0091", "Food"],
  ["SWEETGREEN IRVINE", "Food"],
  ["MCDONALD'S F12345", "Food"],
  ["TACO BELL #031234", "Food"],
  ["85C BAKERY CAFE", "Food"],
  ["DOORDASH*CHIPOTLE", "Delivery"],
  ["UBER *EATS", "Delivery"],
  ["GRUBHUB*PANDAEXPRESS", "Delivery"],
  ["INSTACART", "Delivery"],
  ["CAVIAR*SUSHI ROKU", "Delivery"],
  ["LYFT *RIDE", "Transport"],
  ["UBER *TRIP", "Transport"],
  ["METROLINK TVM", "Transport"],
  ["OCTA BUS PASS", "Transport"],
  ["LIME*RIDE", "Transport"],
  ["AMTRAK 0123456789", "Transport"],
  ["SHELL OIL 57444", "Gas"],
  ["CHEVRON 0091234", "Gas"],
  ["ARCO #42155", "Gas"],
  ["MOBIL 12345", "Gas"],
  ["UNION 76", "Gas"],
  ["IRVINE CO APT COMMUNITIES", "Rent"],
  ["AVALONBAY RENT PAYMENT", "Rent"],
  ["BILT RENT", "Rent"],
  ["NETFLIX.COM", "Subscriptions"],
  ["SPOTIFY USA", "Subscriptions"],
  ["APPLE.COM/BILL", "Subscriptions"],
  ["HULU 877-8244858", "Subscriptions"],
  ["OPENAI *CHATGPT SUBSCR", "Subscriptions"],
  ["ADOBE *CREATIVE CLD", "Subscriptions"],
  ["AMAZON PRIME*2K3AB", "Subscriptions"],
  ["YOUTUBEPREMIUM", "Subscriptions"],
  ["NOTION LABS", "Subscriptions"],
  ["AMC 1234 IRVINE SPECTRUM", "Fun"],
  ["REGAL CINEMAS", "Fun"],
  ["STEAMGAMES.COM", "Fun"],
  ["TICKETMASTER", "Fun"],
  ["LIVE NATION", "Fun"],
  ["DISNEYLAND RESORT", "Fun"],
  ["BOWLERO", "Fun"],
  ["TOPGOLF", "Fun"],
  ["TARGET 00012345", "Misc"],
  ["AMAZON MKTP US*2K3AB", "Misc"],
  ["CVS/PHARMACY #09812", "Misc"],
  ["WALGREENS #1234", "Misc"],
  ["UCI BOOKSTORE", "Misc"],
  ["USPS PO 0512340", "Misc"],
  ["BEST BUY 00012345", "Misc"],
  ["IKEA COSTA MESA", "Misc"],
  ["HOME DEPOT #1234", "Misc"],
  ["SEPHORA", "Misc"],
  ["GREAT CLIPS", "Misc"],
];

/** Merchant key -> expected category, keyed the same way import keys them. */
export function expectedLabels(): Map<string, string> {
  return new Map(LABELED.map(([d, c]) => [normalizeMerchant(d), c]));
}

export type Score = {
  total: number;
  answered: number;
  correct: number;
  coverage: number;
  precision: number;
  misses: { merchant: string; expected: string; got: string | null }[];
};

export function scoreLabels(expected: Map<string, string>, got: Labels): Score {
  let answered = 0;
  let correct = 0;
  const misses: Score["misses"] = [];
  for (const [merchant, want] of expected) {
    const label = got.get(merchant) ?? null;
    if (label !== null) answered++;
    if (label === want) correct++;
    else misses.push({ merchant, expected: want, got: label });
  }
  const total = expected.size;
  return {
    total, answered, correct,
    coverage: total ? answered / total : 0,
    precision: answered ? correct / answered : 0,
    misses,
  };
}

export async function runEval(classify: Classify): Promise<Score> {
  const expected = expectedLabels();
  return scoreLabels(expected, await classify([...expected.keys()], CATEGORIES));
}
