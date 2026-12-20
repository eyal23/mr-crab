-- Claude's suggestions for ignoring and resolving, confirmed by the owner in the app's Review tab.
--  kind 'ignore'  : ignore transaction_id
--  kind 'shared'  : transaction_id is a shared expense (my_share optional)
--  kind 'payback' : income transaction_id pays back shared expense expense_id
-- Claude only inserts pending suggestions (finance.propose_marks); only the owner's Confirm applies one.

create table if not exists finance.mark_suggestions (
  id             bigint generated always as identity primary key,
  kind           text not null check (kind in ('ignore', 'shared', 'payback')),
  transaction_id bigint not null references finance.transactions(id) on delete cascade,
  expense_id     bigint references finance.transactions(id) on delete cascade,
  my_share       numeric(14,2) check (my_share >= 0),
  reason         text,
  status         text not null default 'pending' check (status in ('pending', 'accepted', 'dismissed')),
  created_at     timestamptz not null default now(),
  decided_at     timestamptz,
  check ((kind = 'payback') = (expense_id is not null))
);
-- One open suggestion per kind and transaction.
create unique index if not exists mark_suggestions_one_pending
  on finance.mark_suggestions (kind, transaction_id) where status = 'pending';

alter table finance.mark_suggestions enable row level security;
revoke all on finance.mark_suggestions from public, anon, authenticated;
grant select, update on finance.mark_suggestions to authenticated;
create policy owner_all on finance.mark_suggestions for all to authenticated
  using ((select finance.is_owner())) with check ((select finance.is_owner()));

-- How Claude writes suggestions, one batch per call:
-- select finance.propose_marks('[
--   {"kind": "ignore",  "transaction_id": 1, "reason": "duplicate of the Bit entry"},
--   {"kind": "shared",  "transaction_id": 2, "my_share": 120, "reason": "dinner for four"},
--   {"kind": "payback", "transaction_id": 3, "expense_id": 2, "reason": "Bit from Dana the next day"}]'::jsonb);
-- Skips anything already true, anything the owner dismissed before, and anything already pending.
create or replace function finance.propose_marks(p jsonb)
returns int language plpgsql set search_path = '' as $$
declare n int;
begin
  insert into finance.mark_suggestions (kind, transaction_id, expense_id, my_share, reason)
  select e->>'kind', (e->>'transaction_id')::bigint, (e->>'expense_id')::bigint, (e->>'my_share')::numeric, e->>'reason'
  from jsonb_array_elements(p) e
  join finance.transactions t on t.id = (e->>'transaction_id')::bigint
  left join finance.transaction_marks m on m.transaction_id = t.id
  left join finance.paybacks pb on pb.income_id = t.id
  where e->>'kind' in ('ignore', 'shared', 'payback')
    and not (e->>'kind' = 'ignore' and coalesce(m.ignored, false))
    and not (e->>'kind' = 'shared' and (coalesce(m.shared, false) or t.charged_amount >= 0))
    and not (e->>'kind' = 'payback' and (pb.income_id is not null or t.charged_amount <= 0
             or not exists (select 1 from finance.transactions x where x.id = (e->>'expense_id')::bigint and x.charged_amount < 0)))
    and not exists (
      select 1 from finance.mark_suggestions s
      where s.kind = e->>'kind' and s.transaction_id = t.id
        and s.expense_id is not distinct from (e->>'expense_id')::bigint
        and s.status = 'dismissed')
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function finance.propose_marks(jsonb) from public, anon, authenticated;

-- Pending suggestions for the app.
create or replace view public.fin_mark_suggestions with (security_invoker = true) as
select id, kind, transaction_id, expense_id, my_share, reason, created_at
from finance.mark_suggestions where status = 'pending';
revoke all on public.fin_mark_suggestions from public, anon;
grant select on public.fin_mark_suggestions to authenticated;

-- Confirm applies the suggestion; a payback also marks its expense as shared.
create or replace function public.fin_accept_suggestion(p_id bigint)
returns void language plpgsql security invoker set search_path = '' as $$
declare s finance.mark_suggestions;
begin
  select * into s from finance.mark_suggestions where id = p_id and status = 'pending';
  if not found then return; end if;
  if s.kind = 'ignore' then
    perform public.fin_set_ignored(s.transaction_id, true);
  elsif s.kind = 'shared' then
    perform public.fin_set_shared(s.transaction_id, true);
    if s.my_share is not null then perform public.fin_set_my_share(s.transaction_id, s.my_share); end if;
  else
    if not coalesce((select shared from finance.transaction_marks where transaction_id = s.expense_id), false) then
      perform public.fin_set_shared(s.expense_id, true);
    end if;
    perform public.fin_link_payback(s.transaction_id, s.expense_id);
  end if;
  update finance.mark_suggestions set status = 'accepted', decided_at = now() where id = p_id;
end $$;

create or replace function public.fin_dismiss_suggestion(p_id bigint)
returns void language sql security invoker set search_path = '' as $$
  update finance.mark_suggestions set status = 'dismissed', decided_at = now() where id = p_id and status = 'pending';
$$;

revoke all on function public.fin_accept_suggestion(bigint), public.fin_dismiss_suggestion(bigint) from public, anon;
grant execute on function public.fin_accept_suggestion(bigint), public.fin_dismiss_suggestion(bigint) to authenticated;
