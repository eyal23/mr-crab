-- Budget plan: monthly net income, fixed costs, and a monthly amount per category (finance.budgets).
-- A month's plan stays in effect for later months until a newer month is saved, so the numbers are
-- stored once. Only the signed-in owner can read or change these; the scraper's writer has no grants.

create table if not exists finance.budget_months (
  month         date primary key check (extract(day from month) = 1),
  net_income    numeric(14,2) not null check (net_income >= 0),
  savings       numeric(14,2) check (savings >= 0),          -- null until decided
  draft         boolean not null default true,               -- true while the category amounts are estimates
  note          text
);

create table if not exists finance.fixed_costs (
  id           bigint generated always as identity primary key,
  name         text not null,
  amount       numeric(14,2) not null check (amount >= 0),   -- per month
  category_id  bigint references finance.categories(id),
  active_from  date not null default date_trunc('month', now())::date,
  active_to    date,                                          -- null = still active
  sort         int not null default 100
);

alter table finance.budget_months enable row level security;
alter table finance.fixed_costs enable row level security;
revoke all on finance.budget_months, finance.fixed_costs from public, anon, authenticated;
grant select, insert, update, delete on finance.budget_months, finance.fixed_costs to authenticated;
create policy owner_all on finance.budget_months for all to authenticated
  using ((select finance.is_owner())) with check ((select finance.is_owner()));
create policy owner_all on finance.fixed_costs for all to authenticated
  using ((select finance.is_owner())) with check ((select finance.is_owner()));

create or replace view public.fin_budget_months with (security_invoker = true) as
select month, net_income, savings, draft, note from finance.budget_months;
create or replace view public.fin_fixed_costs with (security_invoker = true) as
select id, name, amount, category_id, active_from, active_to, sort from finance.fixed_costs;
revoke all on public.fin_budget_months, public.fin_fixed_costs from public, anon;
grant select on public.fin_budget_months, public.fin_fixed_costs to authenticated;

-- Save the plan for a month: income, savings (null = not decided), draft flag and category amounts
-- in one call, e.g. select fin_save_plan('2027-01-01', 11230, null, false, '{"12": 2000, "13": 600}').
create or replace function public.fin_save_plan(p_month date, p_net_income numeric, p_savings numeric,
                                                p_draft boolean, p_amounts jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare m date := date_trunc('month', p_month)::date;
begin
  insert into finance.budget_months (month, net_income, savings, draft) values (m, p_net_income, p_savings, p_draft)
  on conflict (month) do update set net_income = excluded.net_income, savings = excluded.savings, draft = excluded.draft;
  delete from finance.budgets where month = m;
  insert into finance.budgets (month, category_id, amount)
  select m, k::bigint, v::numeric from jsonb_each_text(coalesce(p_amounts, '{}')) as e(k, v) where v::numeric > 0;
end $$;

create or replace function public.fin_save_fixed_cost(p_id bigint, p_name text, p_amount numeric, p_category bigint)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare v_id bigint;
begin
  if p_id is null then
    insert into finance.fixed_costs (name, amount, category_id) values (trim(p_name), p_amount, p_category) returning id into v_id;
  else
    update finance.fixed_costs set name = trim(p_name), amount = p_amount, category_id = p_category where id = p_id returning id into v_id;
  end if;
  return v_id;
end $$;

-- Stopping a fixed cost keeps its history: it ends at the end of last month.
create or replace function public.fin_end_fixed_cost(p_id bigint)
returns void language sql security invoker set search_path = '' as $$
  update finance.fixed_costs set active_to = (date_trunc('month', now()) - interval '1 day')::date where id = p_id;
$$;

revoke all on function public.fin_save_plan(date, numeric, numeric, boolean, jsonb),
                       public.fin_save_fixed_cost(bigint, text, numeric, bigint), public.fin_end_fixed_cost(bigint) from public, anon;
grant execute on function public.fin_save_plan(date, numeric, numeric, boolean, jsonb),
                          public.fin_save_fixed_cost(bigint, text, numeric, bigint), public.fin_end_fixed_cost(bigint) to authenticated;

-- His numbers (stated 2026-12-19): net income 11,230 a month, steady; fixed costs as he listed them.
-- Category amounts are Claude's draft estimates, to tune after the first scrapes. Savings not decided.
insert into finance.budget_months (month, net_income, savings, draft, note)
values ('2026-12-01', 11230, null, true, 'Category amounts are draft estimates; tune after the first scrapes')
on conflict (month) do nothing;

insert into finance.fixed_costs (name, amount, category_id, active_from, sort)
select v.name, v.amount, (select id from finance.categories where name = 'Home'), '2026-12-01', v.sort
from (values ('Rent', 3460, 10), ('House keeping', 60, 20), ('Arnona', 186, 30), ('Water', 40, 40),
             ('Electricity', 245, 50), ('Tami4', 24, 60), ('Internet', 40, 70)) v(name, amount, sort)
where not exists (select 1 from finance.fixed_costs);

insert into finance.budgets (month, category_id, amount)
select '2026-12-01', c.id, v.amount
from (values ('Food', 2000), ('Going out', 600), ('Shopping', 500), ('Health and sport', 500),
             ('Subscriptions', 350), ('Transport', 300), ('Gifts and other', 300)) v(name, amount)
join finance.categories c on c.name = v.name
on conflict (month, category_id) do nothing;
