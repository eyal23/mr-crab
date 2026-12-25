-- Claude can suggest spreading a transaction over several months; the owner confirms it in Review.
-- propose_marks stays the only way to add suggestions (insert-only, never writes spreads itself);
-- only fin_accept_suggestion, run by the owner from the app, writes finance.transaction_spreads.
--
-- select finance.propose_marks('[{"kind": "spread", "transaction_id": 123, "months": 2,
--                                 "start_month": "2026-11-01", "reason": "two months of electricity"}]'::jsonb);
-- start_month is optional (defaults to the month the transaction counts in). Skips transactions that
-- are already spread, months outside 2-36, and suggestions dismissed before.

alter table finance.mark_suggestions add column if not exists spread_months int;
alter table finance.mark_suggestions add column if not exists spread_start date;
alter table finance.mark_suggestions drop constraint if exists mark_suggestions_kind_check;
alter table finance.mark_suggestions add constraint mark_suggestions_kind_check
  check (kind in ('ignore', 'shared', 'payback', 'spread'));
alter table finance.mark_suggestions add constraint mark_suggestions_spread_target
  check ((kind = 'spread') = (spread_months is not null and spread_start is not null)
         and (spread_months is null or spread_months between 2 and 36));

create or replace function finance.propose_marks(p jsonb)
returns int language plpgsql set search_path = '' as $$
declare n int;
begin
  insert into finance.mark_suggestions (kind, transaction_id, expense_id, expense_ids, amounts, my_share, reason, spread_months, spread_start)
  select x.kind, x.tid, x.ids[1], case when x.kind = 'payback' then x.ids end, x.amounts, x.my_share, x.reason,
         case when x.kind = 'spread' then x.months end,
         case when x.kind = 'spread' then date_trunc('month', coalesce(x.start, coalesce(t.processed_date, t.txn_date)))::date end
  from (
    select e->>'kind' as kind, (e->>'transaction_id')::bigint as tid,
           case when e ? 'expense_ids' then array(select jsonb_array_elements_text(e->'expense_ids')::bigint)
                when e ? 'expense_id' and e->>'expense_id' is not null then array[(e->>'expense_id')::bigint] end as ids,
           case when e ? 'amounts' then array(select nullif(v, 'null')::numeric from jsonb_array_elements_text(e->'amounts') v) end as amounts,
           (e->>'my_share')::numeric as my_share, e->>'reason' as reason,
           (e->>'months')::int as months, (e->>'start_month')::date as start
    from jsonb_array_elements(p) e
  ) x
  join finance.transactions t on t.id = x.tid
  left join finance.transaction_marks m on m.transaction_id = t.id
  left join finance.transaction_spreads sp on sp.transaction_id = t.id
  where x.kind in ('ignore', 'shared', 'payback', 'spread')
    and not (x.kind = 'spread' and (x.months is null or x.months not between 2 and 36 or sp.transaction_id is not null))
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

create or replace function public.fin_accept_suggestion(p_id bigint)
returns void language plpgsql security invoker set search_path = '' as $$
declare s finance.mark_suggestions; ids bigint[]; i int;
begin
  select * into s from finance.mark_suggestions where id = p_id and status = 'pending';
  if not found then return; end if;
  if s.kind = 'ignore' then
    perform public.fin_set_ignored(s.transaction_id, true);
  elsif s.kind = 'spread' then
    perform public.fin_set_spread(s.transaction_id, s.spread_months, s.spread_start);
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
revoke all on function public.fin_accept_suggestion(bigint) from public, anon;
grant execute on function public.fin_accept_suggestion(bigint) to authenticated;

create or replace view public.fin_mark_suggestions with (security_invoker = true) as
select id, kind, transaction_id, expense_id, my_share, reason, created_at,
       coalesce(expense_ids, case when expense_id is not null then array[expense_id] end) as expense_ids,
       amounts, spread_months, spread_start
from finance.mark_suggestions where status = 'pending';
revoke all on public.fin_mark_suggestions from public, anon;
grant select on public.fin_mark_suggestions to authenticated;
