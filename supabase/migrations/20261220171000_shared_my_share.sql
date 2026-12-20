-- A shared expense can record the owner's own share, so the app can show how much is still owed
-- (amount − my share − paid back) and when it's resolved. Null = share not set yet.
alter table finance.transaction_marks add column if not exists my_share numeric(14,2) check (my_share >= 0);

create or replace function public.fin_set_my_share(p_transaction bigint, p_my_share numeric)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not coalesce((select shared from finance.transaction_marks where transaction_id = p_transaction), false) then
    raise exception 'mark the expense as shared first';
  end if;
  update finance.transaction_marks set my_share = p_my_share where transaction_id = p_transaction;
end $$;
revoke all on function public.fin_set_my_share(bigint, numeric) from public, anon;
grant execute on function public.fin_set_my_share(bigint, numeric) to authenticated;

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
       coalesce(back.amount, 0) as paid_back,
       m.my_share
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
