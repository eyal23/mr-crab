# mr-crab

A personal finance app in the spirit of Money Manager, on top of the `finance` Supabase project that the
bank scraper fills. Expo (React Native) web app, installed on the iPhone home screen like Gym Pal.

```
app/                    Expo app (Expo Router, TypeScript)
supabase/migrations/    App access to the finance schema, the category review flow, the budget plan
supabase/tests/         SQL tests for who can read and change what (plain Postgres)
supabase/finance_schema.sql  The scraper's schema as first applied, for the tests
```

## Screens

- **Review**: Claude proposes a category for every transaction; confirm with one tap or pick another.
- **Trans.**: Daily list, Calendar and Monthly views with income, expenses and total for the month.
- **Stats**: spending or income by category as a donut, tap a category for its transactions.
- **Budget**: net income, fixed costs, category budgets, savings and what's unassigned; spent vs budget per
  category with a marker for how far through the month it is.
- **More**: accounts and last scrape, categories, fixed costs, budget plan, sign out.

Card bills, transfers between own accounts and savings are categories of kind `excluded`: left out of
spending and income, so a card purchase isn't counted twice. Card installments count in the month they're
charged (`effective_date`).

## Who can do what

| | Owner (signed in, in `finance.owners`) | Other signed-in account | Anonymous | Scraper (`scraper_writer`) |
|---|---|---|---|---|
| Accounts, transactions, scrape runs | read | nothing | nothing | writes (unchanged) |
| Categories, assignments, budgets, plan, fixed costs | read/write | nothing | nothing | nothing |

The app reads `public.fin_*` views (security invoker, so RLS applies) and writes through `public.fin_*`
functions. The `finance` schema itself stays off the Data API. Only the publishable key ships in the app.

## Claude's category proposals

A routine reads transactions with no confirmed category and writes proposals with:

```sql
-- what still needs a proposal or a check
select id, txn_date, description, memo, charged_amount, original_currency, category_id, category_source
from public.fin_transactions where not verified order by effective_date desc;   -- as postgres, no RLS

select finance.propose_categories('[{"transaction_id": 123, "category": "Food", "note": "supermarket"}]'::jsonb);
```

`propose_categories` matches categories by name, stores them as `source = 'claude'`, `verified = false`,
updates earlier unverified proposals, and never touches a row the owner verified. A trigger also refuses
any change to a verified row that doesn't come from the app (a signed-in request).

## Run the tests

```sh
PGHOST=localhost PGUSER=postgres supabase/tests/run.sh supabase/finance_schema.sql
```

## Run the app

```sh
cd app && cp .env.example .env && npm install
npx expo start --web                 # real data, sign-in
EXPO_PUBLIC_DEMO=1 npx expo start --web   # sample data, no sign-in
```

## First-time setup

1. Apply `supabase/migrations/*` to the finance project.
2. Create the sign-in in the app (Create account), confirm the email.
3. Add that account as the owner: `insert into finance.owners (user_id) values ('<user id>');`
   (More shows the account id).
4. In Supabase: Authentication > Sign In / Providers > turn off "Allow new users to sign up".

## Claude's ignore and resolve suggestions

```sql
select finance.propose_marks('[
  {"kind": "ignore",  "transaction_id": 1, "reason": "duplicate of the Bit entry"},
  {"kind": "shared",  "transaction_id": 2, "my_share": 120, "reason": "dinner for four"},
  {"kind": "payback", "transaction_id": 3, "expense_id": 2, "reason": "Bit from a friend the next day"}]'::jsonb);
```

A payback can name several expenses at once, with optional amounts in the same order (null = automatic):
`{"kind": "payback", "transaction_id": 3, "expense_ids": [2, 5, 9], "amounts": [24, null, null]}`.

Rows land in `finance.mark_suggestions` as `pending` and show on the Review tab. Confirm applies one
(a payback also marks its expense shared); Dismiss marks it `dismissed`, and it isn't proposed again.
Already-true marks and already-pending suggestions are skipped. Applied state lives in
`finance.transaction_marks` (ignored, shared, my_share) and `finance.paybacks` (income_id, expense_id,
optional amount; one income can pay back many expenses). `finance.payback_allocations` works out how much
of each income goes to each expense: set amounts first, then the rest oldest expense first, up to what's
owed on each, with any leftover on the newest.
