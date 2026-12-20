-- Ignored and shared transactions, set by the owner in the app.
--  * ignored: the transaction stays visible but counts nowhere (totals, stats, budget, review).
--  * shared: an expense paid for others; incomes linked to it (paybacks) lower its cost and don't
--    count as income.
-- Additive: the scraper's tables and grants are unchanged, and Claude's category proposals still only
-- write finance.transaction_categories.

create table if not exists finance.transaction_marks (
  transaction_id bigint primary key references finance.transactions(id) on delete cascade,
  ignored        boolean not null default false,
  shared         boolean not null default false
);

-- One payback (an income) belongs to one shared expense; an expense can have several paybacks.
create table if not exists finance.paybacks (
  income_id  bigint primary key references finance.transactions(id) on delete cascade,
  expense_id bigint not null references finance.transactions(id) on delete cascade,
  linked_at  timestamptz not null default now(),
  check (income_id <> expense_id)
);
create index if not exists paybacks_expense_idx on finance.paybacks (expense_id);

alter table finance.transaction_marks enable row level security;
alter table finance.paybacks enable row level security;
revoke all on finance.transaction_marks, finance.paybacks from public, anon, authenticated;
grant select, insert, update, delete on finance.transaction_marks, finance.paybacks to authenticated;
create policy owner_all on finance.transaction_marks for all to authenticated
  using ((select finance.is_owner())) with check ((select finance.is_owner()));
create policy owner_all on finance.paybacks for all to authenticated
  using ((select finance.is_owner())) with check ((select finance.is_owner()));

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
       pb.expense_id as payback_for,
       coalesce(back.amount, 0) as paid_back
from finance.transactions t
join finance.accounts a on a.id = t.account_id
left join finance.transaction_categories tc on tc.transaction_id = t.id
left join lateral (
  select cr.category_id from finance.category_rules cr
  where t.description ilike '%' || cr.pattern || '%'
  order by cr.priority, cr.id limit 1
) r on tc.category_id is null
left join finance.transaction_marks m on m.transaction_id = t.id
left join finance.paybacks pb on pb.income_id = t.id
left join lateral (
  select sum(i.charged_amount) as amount
  from finance.paybacks p join finance.transactions i on i.id = p.income_id
  where p.expense_id = t.id
) back on true;
revoke all on public.fin_transactions from public, anon;
grant select on public.fin_transactions to authenticated;

create or replace function public.fin_set_ignored(p_transaction bigint, p_ignored boolean)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  insert into finance.transaction_marks (transaction_id, ignored) values (p_transaction, p_ignored)
  on conflict (transaction_id) do update set ignored = excluded.ignored;
end $$;

-- Unsharing an expense unlinks its paybacks, so they count as income again.
create or replace function public.fin_set_shared(p_transaction bigint, p_shared boolean)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_shared and (select charged_amount from finance.transactions where id = p_transaction) >= 0 then
    raise exception 'only an expense can be shared';
  end if;
  insert into finance.transaction_marks (transaction_id, shared) values (p_transaction, p_shared)
  on conflict (transaction_id) do update set shared = excluded.shared;
  if not p_shared then
    delete from finance.paybacks where expense_id = p_transaction;
  end if;
end $$;

-- Link an income to a shared expense (replaces an earlier link of that income), or unlink it with null.
create or replace function public.fin_link_payback(p_income bigint, p_expense bigint)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_expense is null then
    delete from finance.paybacks where income_id = p_income;
    return;
  end if;
  if (select charged_amount from finance.transactions where id = p_income) <= 0 then
    raise exception 'a payback must be money in';
  end if;
  if not coalesce((select shared from finance.transaction_marks where transaction_id = p_expense), false) then
    raise exception 'mark the expense as shared first';
  end if;
  insert into finance.paybacks (income_id, expense_id) values (p_income, p_expense)
  on conflict (income_id) do update set expense_id = excluded.expense_id, linked_at = now();
end $$;

revoke all on function public.fin_set_ignored(bigint, boolean), public.fin_set_shared(bigint, boolean),
                       public.fin_link_payback(bigint, bigint) from public, anon;
grant execute on function public.fin_set_ignored(bigint, boolean), public.fin_set_shared(bigint, boolean),
                          public.fin_link_payback(bigint, bigint) to authenticated;
