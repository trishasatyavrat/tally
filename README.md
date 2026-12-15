# tally

Budget tracking and bill splitting in one app. Set a monthly cap per
category, log expenses or import a bank CSV, split shared costs with your
group, and settle up in as few payments as possible.

I'm building it because I want to track my own budget with it:
Splitwise plus a budget app, simple enough that a college student
actually keeps using it.

## Stack

Next.js (App Router), TypeScript, React, Tailwind, Prisma, Postgres.
Claude API for categorizing merchants I haven't labeled yet. Deploy
target: Vercel.

## Status

Runs locally. You can:

- add expenses by hand, or import a bank CSV (re-imports are deduplicated)
- label a merchant once, and every later visit is categorized for you
- let the AI label merchants you've never seen, if an API key is set
- set monthly caps and see spend against each cap
- see each category's month-end pace and a daily allowance
- get suggested caps from your last three months on /plan
- create groups, split shared expenses in exact cents, and see who pays whom

Checklist:

- [x] Next.js scaffold, Prisma schema (User/Expense/Category/Budget/Group/Split)
- [x] Local Postgres, first migration, seeded categories
- [x] Expense entry, recent list, dashboard with category cap bars
- [x] CSV import (quoted fields, several bank layouts, fingerprint dedupe)
- [x] Merchant memory: learns from your labels, applies on import, no AI
- [x] AI categorization for merchants memory hasn't seen
- [x] Accuracy eval: 60 labeled merchants, coverage and precision
- [ ] Live eval number (needs a key: `npm run eval:ai`)
- [x] Real-use check: the AI's guess is kept, so the dashboard counts how many you kept vs changed
- [x] Settle-up algorithm (net balances to fewest payments, property-tested)
- [x] Groups and splitting UI: exact cents, live balances, settle-up list
- [x] Spending pace on the dashboard
- [x] Monthly plan: suggested caps from your median month, one-click apply
- [ ] AI-written monthly digest on top of the plan numbers
- [x] CI: typecheck, lint, tests against Postgres, build, Docker image
- [ ] Auth, deploy

## How categorization works

1. **Merchant memory first.** Bank descriptions are normalized
   ("SQ *BLUE BOTTLE COFFEE 0231 IRVINE CA" becomes "blue bottle coffee"),
   and a merchant you've labeled before gets the same category again. Free
   and exact.
2. **Then the AI, for what's left.** Only merchant names are sent: no
   amounts, dates or account details. It picks from your categories or
   says "unknown", and unknown stays blank for you to label. A blank beats
   a wrong guess.
3. **AI labels never teach the memory.** Rules only learn from labels you
   set by hand, so one wrong guess can't spread.

Every expense records who categorized it (`MANUAL`, `RULE` or `AI`), and
the dashboard shows it. The eval scores two things: **coverage** (how
often it answers) and **precision** (how often an answer is right).
Precision is the one I care about. The eval is 60 merchants I labeled; the
dashboard also counts, on your own data, how many AI labels you kept when
you reviewed them.

## Develop

```bash
npm install
createdb tally_dev                    # local Postgres
cp .env.example .env                  # DATABASE_URL; optional ANTHROPIC_API_KEY
npx prisma migrate dev                # create the tables
psql -d tally_dev -f prisma/seed.sql  # seed the default categories
npm run dev                           # http://localhost:3000
npm test                              # unit, property and database tests (no API calls)
npm run eval:ai                       # live accuracy eval, one API request
npm run typecheck && npm run lint
docker build -t tally .               # production image
```

CI (`.github/workflows/ci.yml`) spins up a throwaway Postgres, applies the
committed migrations, runs the same checks, then builds the Docker image.

`docs/LEARNING.md` is my lab notebook: what each piece does, why it's
built that way, and the bugs I hit.

## Design notes

- **Money is `Decimal`, never `float`.** Amounts go from the form to
  Postgres as strings, so they never pass through a JS float.
- **Category totals are summed in the database**, in one round trip.
- **Settle-up is computed, not stored.** Who owes whom comes from the
  split rows, so there's no second copy to drift.

## Not covered

Native mobile apps (web first), bank linking through Plaid (CSV import
instead, so no bank credentials), and multiple currencies.
