-- One income can pay back several shared expenses (e.g. one Bit transfer settling months of a bill).
--  * finance.paybacks is keyed by (income_id, expense_id), with an optional amount per link.
--  * A link without an amount gets its share automatically: the income's money (minus any set amounts)
--    goes to its linked expenses oldest first, each up to what's still owed on it (cost − my share −
--    set amounts from other incomes); anything left over goes to the newest one.
--  * Existing links are kept as they are.
--  * Claude's payback suggestions can name several expenses ("expense_ids") and optional "amounts".

alter table finance.paybacks drop constraint paybacks_pkey;
alter table finance.paybacks add primary key (income_id, expense_id);
alter table finance.paybacks add column if not exists amount numeric(14,2) check (amount > 0);
create index if not exists paybacks_income_idx on finance.paybacks (income_id);

-- How much of each income goes to each linked expense.
create or replace view finance.payback_allocations with (security_invoker = true) as
with links as (
  select p.income_id, p.expense_id, p.amount, i.charged_amount as income_amount,
         e.txn_date as expense_date, -e.charged_amount as expense_cost, coalesce(m.my_share, 0) as my_share
  from finance.paybacks p
  join finance.transactions i on i.id = p.income_id
  join finance.transactions e on e.id = p.expense_id
  left join finance.transaction_marks m on m.transaction_id = p.expense_id
),
set_on_expense as (select expense_id, sum(amount) as total from finance.paybacks where amount is not null group by expense_id),
set_on_income as (select income_id, sum(amount) as total from finance.paybacks where amount is not null group by income_id),
auto as (
  select l.income_id, l.expense_id, l.expense_date,
         greatest(0, l.expense_cost - l.my_share - coalesce(se.total, 0)) as need,
         greatest(0, l.income_amount - coalesce(si.total, 0)) as remaining
  from links l
  left join set_on_expense se on se.expense_id = l.expense_id
  left join set_on_income si on si.income_id = l.income_id
  where l.amount is null
),
ordered as (
  select a.*,
         coalesce(sum(need) over (partition by income_id order by expense_date, expense_id
                                  rows between unbounded preceding and 1 preceding), 0) as before,
         sum(need) over (partition by income_id) as total_need,
         row_number() over (partition by income_id order by expense_date desc, expense_id desc) = 1 as is_last
  from auto a
)
select income_id, expense_id, amount, amount as applied from links where amount is not null
union all
select income_id, expense_id, null::numeric,
       least(need, greatest(0, remaining - before))
         + case when is_last then greatest(0, remaining - total_need) else 0 end
from ordered;
revoke all on finance.payback_allocations from public, anon;
grant select on finance.payback_allocations to authenticated;

create or replace view public.fin_paybacks with (security_invoker = true) as
select income_id, expense_id, amount, applied from finance.payback_allocations;
revoke all on public.fin_paybacks from public, anon;
grant select on public.fin_paybacks to authenticated;

-- payback_for keeps its meaning for one link (the first expense); payback_expense_ids lists them all.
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
       pb.expense_ids as payback_expense_ids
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
) back on back.expense_id = t.id;
revoke all on public.fin_transactions from public, anon;
grant select on public.fin_transactions to authenticated;

-- Link an income to a shared expense, keeping its other links; null unlinks the income from everything.
create or replace function public.fin_link_payback(p_income bigint, p_expense bigint)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_expense is null then
    delete from finance.paybacks where income_id = p_income;
    return;
  end if;
  perform public.fin_add_payback(p_income, p_expense, null);
end $$;

-- Add or update one link; p_amount null = split automatically.
create or replace function public.fin_add_payback(p_income bigint, p_expense bigint, p_amount numeric)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if (select charged_amount from finance.transactions where id = p_income) <= 0 then
    raise exception 'a payback must be money in';
  end if;
  if not coalesce((select shared from finance.transaction_marks where transaction_id = p_expense), false) then
    raise exception 'mark the expense as shared first';
  end if;
  insert into finance.paybacks (income_id, expense_id, amount) values (p_income, p_expense, p_amount)
  on conflict (income_id, expense_id) do update set amount = excluded.amount, linked_at = now();
end $$;

create or replace function public.fin_remove_payback(p_income bigint, p_expense bigint)
returns void language sql security invoker set search_path = '' as $$
  delete from finance.paybacks where income_id = p_income and expense_id = p_expense;
$$;

revoke all on function public.fin_add_payback(bigint, bigint, numeric), public.fin_remove_payback(bigint, bigint) from public, anon;
grant execute on function public.fin_add_payback(bigint, bigint, numeric), public.fin_remove_payback(bigint, bigint) to authenticated;

-- Suggestions: a payback can name several expenses, with optional amounts in the same order.
alter table finance.mark_suggestions drop constraint if exists mark_suggestions_check;
alter table finance.mark_suggestions add column if not exists expense_ids bigint[];
alter table finance.mark_suggestions add column if not exists amounts numeric[];
alter table finance.mark_suggestions add constraint mark_suggestions_payback_target
  check ((kind = 'payback') = (expense_id is not null or expense_ids is not null));

-- select finance.propose_marks('[{"kind": "payback", "transaction_id": 3, "expense_ids": [2, 5, 9],
--                                 "amounts": [24, 24, null], "reason": "roommate settled three Tami4 months"}]'::jsonb);
-- "expense_id" (one) still works. Skips paybacks whose expenses are all linked to that income already.
create or replace function finance.propose_marks(p jsonb)
returns int language plpgsql set search_path = '' as $$
declare n int;
begin
  insert into finance.mark_suggestions (kind, transaction_id, expense_id, expense_ids, amounts, my_share, reason)
  select x.kind, x.tid, x.ids[1], case when x.kind = 'payback' then x.ids end, x.amounts, x.my_share, x.reason
  from (
    select e->>'kind' as kind, (e->>'transaction_id')::bigint as tid,
           case when e ? 'expense_ids' then array(select jsonb_array_elements_text(e->'expense_ids')::bigint)
                when e ? 'expense_id' and e->>'expense_id' is not null then array[(e->>'expense_id')::bigint] end as ids,
           case when e ? 'amounts' then array(select nullif(v, 'null')::numeric from jsonb_array_elements_text(e->'amounts') v) end as amounts,
           (e->>'my_share')::numeric as my_share, e->>'reason' as reason
    from jsonb_array_elements(p) e
  ) x
  join finance.transactions t on t.id = x.tid
  left join finance.transaction_marks m on m.transaction_id = t.id
  where x.kind in ('ignore', 'shared', 'payback')
    and not (x.kind = 'ignore' and coalesce(m.ignored, false))
    and not (x.kind = 'shared' and (coalesce(m.shared, false) or t.charged_amount >= 0))
    and not (x.kind = 'payback' and (
          t.charged_amount <= 0 or x.ids is null or cardinality(x.ids) = 0
          or exists (select 1 from unnest(x.ids) i where not exists (
                select 1 from finance.transactions xe where xe.id = i and xe.charged_amount < 0))
          or not exists (select 1 from unnest(x.ids) i where not exists (
                select 1 from finance.paybacks pb where pb.income_id = t.id and pb.expense_id = i))))
    and not exists (
      select 1 from finance.mark_suggestions s
      where s.kind = x.kind and s.transaction_id = t.id and s.status = 'dismissed'
        and coalesce(s.expense_ids, case when s.expense_id is not null then array[s.expense_id] end)
            is not distinct from (case when x.kind = 'payback' then x.ids end))
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function finance.propose_marks(jsonb) from public, anon, authenticated;

create or replace view public.fin_mark_suggestions with (security_invoker = true) as
select id, kind, transaction_id, expense_id, my_share, reason, created_at,
       coalesce(expense_ids, case when expense_id is not null then array[expense_id] end) as expense_ids,
       amounts
from finance.mark_suggestions where status = 'pending';
revoke all on public.fin_mark_suggestions from public, anon;
grant select on public.fin_mark_suggestions to authenticated;

create or replace function public.fin_accept_suggestion(p_id bigint)
returns void language plpgsql security invoker set search_path = '' as $$
declare s finance.mark_suggestions; ids bigint[]; i int;
begin
  select * into s from finance.mark_suggestions where id = p_id and status = 'pending';
  if not found then return; end if;
  if s.kind = 'ignore' then
    perform public.fin_set_ignored(s.transaction_id, true);
  elsif s.kind = 'shared' then
    perform public.fin_set_shared(s.transaction_id, true);
    if s.my_share is not null then perform public.fin_set_my_share(s.transaction_id, s.my_share); end if;
  else
    ids := coalesce(s.expense_ids, array[s.expense_id]);
    for i in 1 .. cardinality(ids) loop
      if not coalesce((select shared from finance.transaction_marks where transaction_id = ids[i]), false) then
        perform public.fin_set_shared(ids[i], true);
      end if;
      perform public.fin_add_payback(s.transaction_id, ids[i], s.amounts[i]);
    end loop;
  end if;
  update finance.mark_suggestions set status = 'accepted', decided_at = now() where id = p_id;
end $$;
