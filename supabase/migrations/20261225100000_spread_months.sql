-- Spread a transaction over several months, set by the owner in the app.
-- Example: one payment for two months of electricity counts half in each month in totals, stats and
-- budget, while lists still show the real payment on its real date.
-- Additive: the scraper's tables and grants are unchanged.

create table if not exists finance.transaction_spreads (
  transaction_id bigint primary key references finance.transactions(id) on delete cascade,
  months         int  not null check (months between 2 and 36),
  start_month    date not null check (extract(day from start_month) = 1),
  updated_at     timestamptz not null default now()
);

alter table finance.transaction_spreads enable row level security;
revoke all on finance.transaction_spreads from public, anon, authenticated;
grant select, insert, update, delete on finance.transaction_spreads to authenticated;
create policy owner_all on finance.transaction_spreads for all to authenticated
  using ((select finance.is_owner())) with check ((select finance.is_owner()));

-- p_months null or below 2 removes the spread. p_start defaults to the month the transaction counts in.
create or replace function public.fin_set_spread(p_transaction bigint, p_months int, p_start date default null)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_date date;
begin
  if p_months is null or p_months < 2 then
    delete from finance.transaction_spreads where transaction_id = p_transaction;
    return;
  end if;
  select effective_date into v_date from public.fin_transactions where id = p_transaction;
  if v_date is null then raise exception 'transaction not found'; end if;
  insert into finance.transaction_spreads (transaction_id, months, start_month)
  values (p_transaction, p_months, date_trunc('month', coalesce(p_start, v_date))::date)
  on conflict (transaction_id) do update
    set months = excluded.months, start_month = excluded.start_month, updated_at = now();
end $$;
revoke all on function public.fin_set_spread(bigint, int, date) from public, anon;
grant execute on function public.fin_set_spread(bigint, int, date) to authenticated;

-- New columns go at the end of the view, so the existing ones keep their places.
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
       tc.note,
       coalesce(m.ignored, false) as ignored,
       coalesce(m.shared, false) as shared,
       pb.first_expense as payback_for,
       coalesce(back.amount, 0) as paid_back,
       m.my_share,
       pb.expense_ids as payback_expense_ids,
       sp.months as spread_months,
       sp.start_month as spread_start,
       (sp.start_month + make_interval(months => sp.months - 1))::date as spread_end
from finance.transactions t
join finance.accounts a on a.id = t.account_id
left join finance.transaction_categories tc on tc.transaction_id = t.id
left join lateral (
  select cr.category_id from finance.category_rules cr
  where t.description ilike '%' || cr.pattern || '%'
  order by cr.priority, cr.id limit 1
) r on tc.category_id is null
left join finance.transaction_marks m on m.transaction_id = t.id
left join lateral (
  select min(p.expense_id) as first_expense, array_agg(p.expense_id order by p.expense_id) as expense_ids
  from finance.paybacks p where p.income_id = t.id
  having count(*) > 0
) pb on true
left join (
  select pa.expense_id, sum(pa.applied) as amount from finance.payback_allocations pa group by pa.expense_id
) back on back.expense_id = t.id
left join finance.transaction_spreads sp on sp.transaction_id = t.id;
revoke all on public.fin_transactions from public, anon;
grant select on public.fin_transactions to authenticated;
