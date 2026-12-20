-- Money Pal app access to the finance schema.
-- Additive only: the scraper's tables, grants and policies are not changed.
--  * finance.owners: who may use the app (empty until the owner's user id is added).
--  * categories get a kind (expense / income / excluded) and an optional colour. Flat list: parent stays unused.
--  * category assignments get a verified flag: Claude proposes (source 'claude', unverified), the owner
--    confirms or changes it in the app (verified). A trigger keeps verified rows from being changed
--    outside the app.
--  * the signed-in owner can read everything and edit categories, rules, assignments and budgets;
--    accounts, transactions and scrape runs stay read-only (only the scraper writes them).
--  * the app talks to public views and functions (finance itself stays off the Data API).

create table if not exists finance.owners (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table finance.owners enable row level security;   -- no policies: clients can't read or write it
revoke all on finance.owners from public, anon, authenticated;

create or replace function finance.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from finance.owners o where o.user_id = (select auth.uid()));
$$;
revoke all on function finance.is_owner() from public, anon;
grant execute on function finance.is_owner() to authenticated;

alter table finance.categories
  add column if not exists kind text not null default 'expense' check (kind in ('expense', 'income', 'excluded')),
  add column if not exists color text check (color ~ '^#[0-9A-Fa-f]{6}$'),
  add column if not exists sort int not null default 100;

grant usage on schema finance to authenticated;
grant select on finance.accounts, finance.transactions, finance.scrape_runs,
                finance.categories, finance.category_rules, finance.transaction_categories, finance.budgets
  to authenticated;
grant insert, update, delete on finance.categories, finance.category_rules,
                                finance.transaction_categories, finance.budgets to authenticated;

-- Read policies for the owner on every table, write policies on the four owner-managed tables.
create policy owner_read on finance.accounts for select to authenticated using ((select finance.is_owner()));
create policy owner_read on finance.transactions for select to authenticated using ((select finance.is_owner()));
create policy owner_read on finance.scrape_runs for select to authenticated using ((select finance.is_owner()));
create policy owner_all on finance.categories for all to authenticated
  using ((select finance.is_owner())) with check ((select finance.is_owner()));
create policy owner_all on finance.category_rules for all to authenticated
  using ((select finance.is_owner())) with check ((select finance.is_owner()));
create policy owner_all on finance.transaction_categories for all to authenticated
  using ((select finance.is_owner())) with check ((select finance.is_owner()));
create policy owner_all on finance.budgets for all to authenticated
  using ((select finance.is_owner())) with check ((select finance.is_owner()));

create or replace view public.fin_accounts with (security_invoker = true) as
select id, company, account_last4, label, balance, balance_at from finance.accounts;

create or replace view public.fin_categories with (security_invoker = true) as
select id, name, parent, kind, color, sort from finance.categories;

create or replace view public.fin_category_rules with (security_invoker = true) as
select id, pattern, category_id, priority from finance.category_rules;

create or replace view public.fin_budgets with (security_invoker = true) as
select month, category_id, amount from finance.budgets;

create or replace view public.fin_scrape_runs with (security_invoker = true) as
select id, company, started_at, ok, error_type, txn_count from finance.scrape_runs;

-- Writes, run as the signed-in user (security invoker), so RLS still applies.
create or replace function public.fin_save_category(p_id bigint, p_name text, p_parent bigint, p_kind text, p_color text)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare v_id bigint;
begin
  if p_id is null then
    insert into finance.categories (name, parent, kind, color) values (trim(p_name), p_parent, p_kind, p_color)
    returning id into v_id;
  else
    update finance.categories set name = trim(p_name), parent = p_parent, kind = p_kind, color = p_color
    where id = p_id returning id into v_id;
  end if;
  return v_id;
end $$;

-- Deleting a category moves its transactions, rules and budgets off it (to nothing / removed).
create or replace function public.fin_delete_category(p_id bigint)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  update finance.categories set parent = null where parent = p_id;
  delete from finance.transaction_categories where category_id = p_id;
  delete from finance.category_rules where category_id = p_id;
  delete from finance.budgets where category_id = p_id;
  delete from finance.categories where id = p_id;
end $$;

create or replace function public.fin_set_budget(p_month date, p_category bigint, p_amount numeric)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_amount is null or p_amount <= 0 then
    delete from finance.budgets where month = date_trunc('month', p_month)::date and category_id = p_category;
  else
    insert into finance.budgets (month, category_id, amount) values (date_trunc('month', p_month)::date, p_category, p_amount)
    on conflict (month, category_id) do update set amount = excluded.amount;
  end if;
end $$;

create or replace function public.fin_add_rule(p_pattern text, p_category bigint, p_priority int default 100)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare v_id bigint;
begin
  insert into finance.category_rules (pattern, category_id, priority) values (trim(p_pattern), p_category, p_priority)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.fin_delete_rule(p_id bigint)
returns void language sql security invoker set search_path = '' as $$
  delete from finance.category_rules where id = p_id;
$$;

-- Verification state on category assignments.
alter table finance.transaction_categories
  add column if not exists verified boolean not null default false,
  add column if not exists proposed_at timestamptz not null default now(),
  add column if not exists verified_at timestamptz;

-- Once the owner has verified a category, only the app (a signed-in request) may change or remove it.
-- Claude's routine (connector / plain SQL session, no request.jwt.claims) can only propose on unverified rows.
create or replace function finance.protect_verified() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.verified and coalesce(current_setting('request.jwt.claims', true), '') = '' then
    raise exception 'transaction % is verified by the owner; change it in the app', old.transaction_id;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists protect_verified on finance.transaction_categories;
create trigger protect_verified before update or delete on finance.transaction_categories
  for each row execute function finance.protect_verified();

-- How Claude writes proposals: one call per batch, never touching verified rows.
-- select finance.propose_categories('[{"transaction_id": 1, "category": "Food", "note": "supermarket"}]');
create or replace function finance.propose_categories(p jsonb)
returns int language plpgsql set search_path = '' as $$
declare n int;
begin
  insert into finance.transaction_categories (transaction_id, category_id, source, note, verified, proposed_at)
  select (e->>'transaction_id')::bigint, c.id, 'claude', e->>'note', false, now()
  from jsonb_array_elements(p) e
  join finance.categories c on c.name = e->>'category'
  on conflict (transaction_id) do update
    set category_id = excluded.category_id, note = excluded.note, proposed_at = now(), source = 'claude'
    where not finance.transaction_categories.verified;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function finance.propose_categories(jsonb) from public, anon, authenticated;

-- App: confirm a proposal as it is.
create or replace function public.fin_confirm_category(p_transaction bigint)
returns void language sql security invoker set search_path = '' as $$
  update finance.transaction_categories set verified = true, verified_at = now() where transaction_id = p_transaction;
$$;
revoke all on function public.fin_confirm_category(bigint) from public, anon;
grant execute on function public.fin_confirm_category(bigint) to authenticated;

-- App: picking a category is a verified, manual choice.
create or replace function public.fin_set_category(p_transaction bigint, p_category bigint, p_note text default null)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_category is null then
    delete from finance.transaction_categories where transaction_id = p_transaction;
  else
    insert into finance.transaction_categories (transaction_id, category_id, source, note, verified, verified_at)
    values (p_transaction, p_category, 'manual', p_note, true, now())
    on conflict (transaction_id) do update
      set category_id = excluded.category_id, source = 'manual', note = coalesce(excluded.note, finance.transaction_categories.note),
          verified = true, verified_at = now();
  end if;
end $$;

-- Transactions with their category. A stored choice (Claude's proposal or the owner's) wins, then the first
-- matching rule (case-insensitive "description contains pattern"), which counts as an unverified proposal.
-- effective_date: card installments count in the month they are charged, not the purchase month.
create or replace view public.fin_transactions with (security_invoker = true) as
select t.id, t.account_id, a.company, a.label as account_label, a.account_last4,
       t.txn_date, t.processed_date,
       case when coalesce(t.installment_total, 0) > 1 then coalesce(t.processed_date, t.txn_date) else t.txn_date end
         as effective_date,
       t.description, t.memo, t.charged_amount, t.original_amount, t.original_currency,
       t.installment_no, t.installment_total, t.status, t.txn_type,
       coalesce(tc.category_id, r.category_id) as category_id,
       case when tc.category_id is not null then tc.source when r.category_id is not null then 'rule' end as category_source,
       coalesce(tc.verified, false) as verified,
       tc.note
from finance.transactions t
join finance.accounts a on a.id = t.account_id
left join finance.transaction_categories tc on tc.transaction_id = t.id
left join lateral (
  select cr.category_id from finance.category_rules cr
  where t.description ilike '%' || cr.pattern || '%'
  order by cr.priority, cr.id limit 1
) r on tc.category_id is null;
revoke all on public.fin_transactions from public, anon;
grant select on public.fin_transactions to authenticated;

-- Supabase grants new public objects to anon by default; this app is for the signed-in owner only.
revoke all on public.fin_transactions, public.fin_accounts, public.fin_categories, public.fin_category_rules,
              public.fin_budgets, public.fin_scrape_runs from public, anon, authenticated;
grant select on public.fin_transactions, public.fin_accounts, public.fin_categories, public.fin_category_rules,
                public.fin_budgets, public.fin_scrape_runs to authenticated;
revoke all on function public.fin_set_category(bigint, bigint, text), public.fin_save_category(bigint, text, bigint, text, text),
                       public.fin_delete_category(bigint), public.fin_set_budget(date, bigint, numeric),
                       public.fin_add_rule(text, bigint, int), public.fin_delete_rule(bigint) from public, anon;
grant execute on function public.fin_set_category(bigint, bigint, text), public.fin_save_category(bigint, text, bigint, text, text),
                          public.fin_delete_category(bigint), public.fin_set_budget(date, bigint, numeric),
                          public.fin_add_rule(text, bigint, int), public.fin_delete_rule(bigint) to authenticated;

-- Starter categories, flat (rename them in the app). Excluded ones are left out of spending and income,
-- so a card purchase isn't counted twice (once on the card, once as the bank's card bill).
insert into finance.categories (name, kind, color, sort) values
  ('Food', 'expense', '#E8684A', 10), ('Home', 'expense', '#9270CA', 20),
  ('Transport', 'expense', '#5B8FF9', 30), ('Health and sport', 'expense', '#5AD8A6', 40),
  ('Subscriptions', 'expense', '#6DC8EC', 50), ('Shopping', 'expense', '#FF9D4D', 60),
  ('Travel', 'expense', '#269A99', 70), ('Going out', 'expense', '#F6BD16', 80),
  ('Gifts and other', 'expense', '#A0A7B4', 90),
  ('Income', 'income', '#2F6FED', 10),
  ('Card bill payment', 'excluded', '#8C8C8C', 10), ('Transfer between own accounts', 'excluded', '#B0B0B0', 20),
  ('Savings and investments', 'excluded', '#6B7A8F', 30)
on conflict (name) do nothing;
