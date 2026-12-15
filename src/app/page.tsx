// The dashboard: this month's spending per category against its cap,
// plus expense entry.
//
// This is a React Server Component - it runs on the server, queries the
// database directly, and ships HTML. No API layer, no client-side data
// fetching, no loading spinner.
import { db } from "@/lib/db";
import { formatUSD, percentOfCap } from "@/lib/money";
import { addExpense, setBudget, setCategory, applyRules, getOrCreateDemoUser } from "./actions";
import { currentMonth } from "@/lib/dates";
import { Nav } from "@/components/nav";
import { computePace, daysInMonth, type PaceStatus } from "@/lib/pace";
import { decimalStringToCents } from "@/lib/split";
import { spendByCategoryMonth, spendKey } from "@/lib/spend";
import { getAiReview } from "@/lib/categorize/review";

// One line under each cap bar. Forecasts are worded as forecasts
// ("on pace for"), facts as facts ("over by").
const PACE_STYLE: Record<PaceStatus, string> = {
  "no-cap": "text-zinc-400",
  "on-track": "text-zinc-500",
  watch: "text-amber-600",
  "over-pace": "text-orange-600",
  "over-cap": "text-red-600",
};

// This page reads the database on every request. Without this line
// Next.js would prerender it once at build time and serve that
// snapshot forever - a dashboard frozen at deploy time.
export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const user = await getOrCreateDemoUser();
  const month = currentMonth();
  const [year, mon] = month.split("-").map(Number);
  const monthStart = new Date(year, mon - 1, 1);
  const monthEnd = new Date(year, mon, 1);

  const [categories, budgets, expenses, spend, uncategorized, review] = await Promise.all([
    db.category.findMany({
      where: { OR: [{ userId: null }, { userId: user.id }] },
      orderBy: { name: "asc" },
    }),
    db.budget.findMany({ where: { userId: user.id, month } }),
    db.expense.findMany({
      where: { userId: user.id, date: { gte: monthStart, lt: monthEnd } },
      include: { category: true },
      orderBy: { date: "desc" },
      take: 20,
    }),
    // Your spending this month: personal expenses in full, group
    // expenses at your share only (src/lib/spend.ts).
    spendByCategoryMonth(user.id, monthStart, monthEnd),
    db.expense.count({ where: { userId: user.id, categoryId: null } }),
    getAiReview(user.id),
  ]);

  const centsFor = (categoryId: string | null) => spend.get(spendKey(categoryId, month)) ?? 0;
  const spentByCategory = new Map(
    [null, ...categories.map((c) => c.id)].map((id) => [id, centsFor(id) / 100])
  );
  const capByCategory = new Map(
    budgets.map((b) => [b.categoryId, Number(b.capAmount)])
  );
  const monthTotal = [...spentByCategory.values()].reduce((a, b) => a + b, 0);

  // Pace runs on exact cents from the database's Decimal strings, not on
  // the display numbers above. Only meaningful for the current month,
  // which is the only month this page shows.
  const today = new Date().getDate();
  const totalDays = daysInMonth(year, mon);
  const centsByCategory = new Map(
    [null, ...categories.map((c) => c.id)].map((id) => [id, centsFor(id)])
  );
  const capCentsByCategory = new Map(
    budgets.map((b) => [b.categoryId, decimalStringToCents(b.capAmount.toString())])
  );
  const usd = (cents: number) => formatUSD(cents / 100);

  return (
    <main className="mx-auto max-w-3xl p-6 font-sans">
      <Nav current="/" />
      <header className="mb-8">
        <h1 className="text-2xl font-semibold">This month</h1>
        <p className="text-sm text-zinc-500">
          {month} — {formatUSD(monthTotal)} spent this month
        </p>
      </header>

      <section className="mb-10">
        <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-zinc-500">
          Add expense
        </h2>
        <form action={addExpense} className="flex flex-wrap gap-2">
          <input
            name="description" placeholder="Chipotle" required
            className="flex-1 min-w-40 rounded border border-zinc-300 px-3 py-2 text-sm"
          />
          <input
            name="amount" placeholder="12.40" inputMode="decimal" required
            className="w-28 rounded border border-zinc-300 px-3 py-2 text-sm"
          />
          <select
            name="categoryId"
            className="rounded border border-zinc-300 px-3 py-2 text-sm"
          >
            <option value="">Uncategorized</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.emoji} {c.name}
              </option>
            ))}
          </select>
          <button className="rounded bg-zinc-900 px-4 py-2 text-sm text-white">
            Add
          </button>
        </form>
      </section>

      <section className="mb-10">
        <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-zinc-500">
          Categories
        </h2>
        <ul className="space-y-3">
          {categories.map((c) => {
            const spent = spentByCategory.get(c.id) ?? 0;
            const cap = capByCategory.get(c.id) ?? null;
            const pct = percentOfCap(spent, cap);
            const over = cap !== null && spent > cap;
            const pace = computePace(centsByCategory.get(c.id) ?? 0,
                                     capCentsByCategory.get(c.id) ?? null, today, totalDays);
            const paceLine =
              pace.status === "no-cap" ? (pace.spentCents > 0 ? `on pace for ${usd(pace.projectedCents)} this month` : null)
              : pace.status === "over-cap" ? `over by ${usd(-pace.remainingCents!)}`
              : pace.status === "over-pace" ? `on pace for ${usd(pace.projectedCents)} · ${usd(pace.dailyAllowanceCents!)}/day keeps you under`
              : `${usd(pace.remainingCents!)} left · ${usd(pace.dailyAllowanceCents!)}/day`;
            return (
              <li key={c.id} className="rounded border border-zinc-200 p-3">
                <div className="flex items-baseline justify-between text-sm">
                  <span>{c.emoji} {c.name}</span>
                  <span className={over ? "font-medium text-red-600" : "text-zinc-600"}>
                    {formatUSD(spent)}{cap !== null && ` / ${formatUSD(cap)}`}
                  </span>
                </div>
                {pct !== null && (
                  <div className="mt-2 h-2 w-full rounded bg-zinc-100">
                    <div
                      className={`h-2 rounded ${over ? "bg-red-500" : "bg-emerald-500"}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )}
                {paceLine && (
                  <p className={`mt-1 text-xs ${PACE_STYLE[pace.status]}`}>{paceLine}</p>
                )}
                <form action={setBudget} className="mt-2 flex gap-2">
                  <input type="hidden" name="categoryId" value={c.id} />
                  <input
                    name="capAmount" placeholder="set cap" inputMode="decimal"
                    className="w-24 rounded border border-zinc-200 px-2 py-1 text-xs"
                  />
                  <button className="text-xs text-zinc-500 underline">save</button>
                </form>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-500">
            Recent
          </h2>
          {uncategorized > 0 && (
            <form action={applyRules} className="text-xs text-zinc-500">
              {uncategorized} uncategorized ·{" "}
              <button className="underline">apply merchant rules</button>
            </form>
          )}
        </div>
        {/* Saving an AI row counts as reviewing it: same category =
            kept, anything else = changed (src/lib/categorize/review.ts). */}
        {(review.waiting > 0 || review.keptRate !== null) && (
          <p className="mb-3 text-xs text-zinc-500">
            AI labels: {review.kept} kept, {review.changed} changed
            {review.keptRate !== null && ` (${Math.round(review.keptRate * 100)}% kept)`}
            {review.waiting > 0 && ` · ${review.waiting} to review: save to keep, or pick another`}
          </p>
        )}
        {expenses.length === 0 ? (
          <p className="text-sm text-zinc-500">Nothing logged yet this month.</p>
        ) : (
          <ul className="divide-y divide-zinc-100 text-sm">
            {expenses.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 flex-1 truncate">
                  {e.description}
                  <span className="ml-2 text-xs text-zinc-400">
                    {e.date.toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                    {e.categorySource !== "MANUAL" && e.categoryId && (
                      <span className="ml-1 rounded bg-zinc-100 px-1 text-[10px] uppercase">{e.categorySource}</span>
                    )}
                  </span>
                </span>
                {/* One tiny form per row: pick a category, save. A human
                    label here is what teaches the merchant rules. */}
                <form action={setCategory} className="flex items-center gap-1">
                  <input type="hidden" name="expenseId" value={e.id} />
                  <select
                    name="categoryId" defaultValue={e.categoryId ?? ""}
                    className={`rounded border px-1 py-0.5 text-xs ${e.categoryId ? "border-zinc-200" : "border-amber-300 bg-amber-50"}`}
                  >
                    <option value="">uncategorized</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>
                    ))}
                  </select>
                  <button className="text-xs text-zinc-500 underline">save</button>
                </form>
                <span className="w-20 text-right tabular-nums">{formatUSD(e.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
