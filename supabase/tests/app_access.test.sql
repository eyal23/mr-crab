-- Run on a plain Postgres after stubs.sql, the finance schema and the app migration.
-- Uses obviously fake rows inside a transaction that is rolled back.
\set ON_ERROR_STOP 1
begin;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a', 'owner@example.test'),
                              ('00000000-0000-0000-0000-00000000000b', 'stranger@example.test');
insert into finance.owners (user_id) values ('00000000-0000-0000-0000-00000000000a');
insert into finance.accounts (company, account_last4, label) values ('demo-bank', '0000', 'SAMPLE');
insert into finance.transactions (account_id, source_key, txn_date, description, charged_amount, status)
select id, k, date '2026-12-01', d, amt, 'completed' from finance.accounts,
  (values ('s1', 'SAMPLE supermarket', -100.00), ('s2', 'SAMPLE ישראכרט bill', -900.00), ('s3', 'SAMPLE salary', 5000.00)) v(k, d, amt);
insert into finance.category_rules (pattern, category_id) select 'ישראכרט', id from finance.categories where name = 'Card bill payment';

-- Claude's routine (plain session) proposes
select finance.propose_categories(('[{"transaction_id": ' || (select id from finance.transactions where source_key='s1') || ', "category": "Food", "note": "supermarket"},
  {"transaction_id": ' || (select id from finance.transactions where source_key='s3') || ', "category": "Income"},
  {"transaction_id": 999999, "category": "No such category"}]')::jsonb) as proposed \gset
select 1 / (:proposed = 2)::int as two_proposals_expected;

-- anon: nothing
set local role anon;
do $$ begin
  begin perform 1 from public.fin_transactions; raise exception 'anon could read'; exception when insufficient_privilege then null; end;
  begin perform public.fin_confirm_category(1); raise exception 'anon could write'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- stranger (signed in, not an owner): sees nothing, changes nothing
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', true);
do $$ begin
  assert (select count(*) from public.fin_transactions) = 0, 'stranger sees transactions';
  assert (select count(*) from public.fin_categories) = 0, 'stranger sees categories';
  begin perform public.fin_save_category(null, 'x', null, 'expense', null); raise exception 'stranger inserted';
  exception when insufficient_privilege then null; end;
  begin perform 1 from finance.owners; raise exception 'stranger read owners'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- owner
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', true);
do $$
declare s1 bigint := (select id from public.fin_transactions where description like '%supermarket');
        s2 bigint := (select id from public.fin_transactions where description like '%bill');
        food bigint := (select id from public.fin_categories where name = 'Food');
        going bigint := (select id from public.fin_categories where name = 'Going out');
begin
  assert (select count(*) from public.fin_transactions) = 3, 'owner sees 3';
  assert (select count(*) from public.fin_transactions where not verified) = 3, '3 unverified';
  assert (select category_source from public.fin_transactions where id = s2) = 'rule', 'rule proposal';
  assert (select category_id from public.fin_transactions where id = s1) = food, 'claude proposal shown';
  perform public.fin_confirm_category(s1);
  assert (select verified from public.fin_transactions where id = s1), 'confirmed';
  perform public.fin_set_category(s2, going, null);
  assert (select verified and category_source = 'manual' from public.fin_transactions where id = s2), 'manual is verified';
  perform public.fin_set_budget(date '2026-11-15', food, 1500);
  assert (select amount from public.fin_budgets where month = date '2026-11-01' and category_id = food) = 1500, 'budget';
  perform public.fin_set_budget(date '2026-11-01', food, 0);
  assert (select count(*) from public.fin_budgets where month = date '2026-11-01') = 0, 'budget removed';
  begin update finance.transactions set charged_amount = 0; raise exception 'owner edited a bank transaction';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- Claude's routine can't overwrite verified rows: propose skips them, direct edits are refused
do $$
declare s1 bigint := (select id from finance.transactions where source_key='s1');
begin
  assert finance.propose_categories(jsonb_build_array(jsonb_build_object('transaction_id', s1, 'category', 'Shopping'))) = 0, 'skipped verified';
  assert (select c.name from finance.transaction_categories tc join finance.categories c on c.id = tc.category_id where transaction_id = s1) = 'Food', 'still Food';
  begin update finance.transaction_categories set category_id = category_id where transaction_id = s1; raise exception 'verified row edited';
  exception when raise_exception then
    if sqlerrm not like '%verified by the owner%' then raise; end if;
  end;
end $$;

-- The scraper's writer still has no access to the owner's tables
set local role scraper_writer;
do $$ begin
  begin perform 1 from finance.transaction_categories; raise exception 'writer read categories'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Budget plan seeded and readable only by the owner
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', true);
do $$ begin
  assert (select count(*) from public.fin_budget_months) = 0, 'stranger sees plan';
  assert (select count(*) from public.fin_fixed_costs) = 0, 'stranger sees fixed costs';
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', true);
do $$ begin
  assert (select net_income from public.fin_budget_months where month = '2026-12-01') = 11230, 'income';
  assert (select sum(amount) from public.fin_fixed_costs) = 4055, 'fixed 4055';
  assert (select sum(amount) from public.fin_budgets where month = '2026-12-01') = 4550, 'categories 4550';
  perform public.fin_save_plan('2027-01-01', 11230, 1000, false,
    jsonb_build_object((select id from public.fin_categories where name = 'Food')::text, 1800));
  assert (select sum(amount) from public.fin_budgets where month = '2027-01-01') = 1800, 'jan saved';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
set local role scraper_writer;
do $$ begin
  begin perform 1 from finance.budget_months; raise exception 'writer read plan'; exception when insufficient_privilege then null; end;
  begin insert into finance.budgets values ('2027-02-01', 1, 1); raise exception 'writer wrote budget'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Ignored and shared transactions, as the owner
insert into finance.transactions (account_id, source_key, txn_date, description, charged_amount, status)
select id, k, date '2026-12-02', d, amt, 'completed' from finance.accounts,
  (values ('s4', 'SAMPLE dinner for four', -400.00), ('s5', 'SAMPLE friend pays back', 100.00), ('s6', 'SAMPLE fee', -5.00)) v(k, d, amt);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', true);
do $$
declare dinner bigint := (select id from public.fin_transactions where description like '%dinner%');
        back bigint := (select id from public.fin_transactions where description like '%pays back');
        fee bigint := (select id from public.fin_transactions where description like '%fee');
begin
  begin perform public.fin_link_payback(back, dinner); raise exception 'linked to an unshared expense';
  exception when raise_exception then if sqlerrm not like '%shared first%' then raise; end if; end;
  perform public.fin_set_shared(dinner, true);
  perform public.fin_link_payback(back, dinner);
  assert (select paid_back from public.fin_transactions where id = dinner) = 100, 'paid back 100';
  assert (select payback_for from public.fin_transactions where id = back) = dinner, 'payback linked';
  begin perform public.fin_set_shared(back, true); raise exception 'shared an income';
  exception when raise_exception then if sqlerrm not like '%only an expense%' then raise; end if; end;
  perform public.fin_set_my_share(dinner, 100);
  assert (select my_share from public.fin_transactions where id = dinner) = 100, 'my share';
  perform public.fin_set_ignored(fee, true);
  assert (select ignored from public.fin_transactions where id = fee), 'ignored';
  perform public.fin_set_shared(dinner, false);
  assert (select payback_for from public.fin_transactions where id = back) is null, 'unshare unlinks';
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', true);
do $$ begin
  assert (select count(*) from finance.transaction_marks) = 0, 'stranger sees marks';
  begin perform public.fin_set_ignored(1, true); raise exception 'stranger marked';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
set local role scraper_writer;
do $$ begin
  begin perform 1 from finance.transaction_marks; raise exception 'writer read marks'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Claude's ignore / shared / payback suggestions
insert into finance.transactions (account_id, source_key, txn_date, description, charged_amount, status)
select id, k, date '2026-12-03', d, amt, 'completed' from finance.accounts,
  (values ('s7', 'SAMPLE pizza for three', -300.00), ('s8', 'SAMPLE Bit from Dana', 100.00), ('s9', 'SAMPLE duplicate', -20.00)) v(k, d, amt);
select finance.propose_marks(jsonb_build_array(
  jsonb_build_object('kind', 'payback', 'transaction_id', (select id from finance.transactions where source_key = 's8'),
                     'expense_id', (select id from finance.transactions where source_key = 's7'), 'reason', 'next day'),
  jsonb_build_object('kind', 'ignore', 'transaction_id', (select id from finance.transactions where source_key = 's9')),
  jsonb_build_object('kind', 'shared', 'transaction_id', (select id from finance.transactions where source_key = 's8')))) as marks \gset
select 1 / (:marks = 2)::int as two_suggestions_expected;  -- shared on an income is skipped
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', true);
do $$ begin assert (select count(*) from public.fin_mark_suggestions) = 0, 'stranger sees suggestions'; end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', true);
do $$
declare pay bigint := (select id from public.fin_mark_suggestions where kind = 'payback');
        ign bigint := (select id from public.fin_mark_suggestions where kind = 'ignore');
        pizza bigint := (select id from public.fin_transactions where description like '%pizza%');
begin
  assert (select count(*) from public.fin_mark_suggestions) = 2, 'owner sees 2';
  perform public.fin_accept_suggestion(pay);
  assert (select shared and paid_back = 100 from public.fin_transactions where id = pizza), 'payback applied, expense shared';
  perform public.fin_dismiss_suggestion(ign);
  assert (select count(*) from public.fin_mark_suggestions) = 0, 'none pending';
  begin insert into finance.mark_suggestions (kind, transaction_id) values ('ignore', pizza); raise exception 'owner inserted';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
-- a dismissed suggestion is not proposed again
select 1 / (finance.propose_marks(jsonb_build_array(jsonb_build_object('kind', 'ignore',
  'transaction_id', (select id from finance.transactions where source_key = 's9')))) = 0)::int as dismissed_not_reproposed;

-- One income resolving several shared expenses
insert into finance.transactions (account_id, source_key, txn_date, description, charged_amount, status)
select id, k, d::date, ds, amt, 'completed' from finance.accounts,
  (values ('t1', '2026-10-05', 'SAMPLE Tami4 Oct', -72.00), ('t2', '2026-11-05', 'SAMPLE Tami4 Nov', -72.00),
          ('t3', '2026-12-05', 'SAMPLE Tami4 Dec', -72.00), ('t4', '2026-12-10', 'SAMPLE roommate settles', 100.00)) v(k, d, ds, amt);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', true);
do $$
declare oct bigint := (select id from public.fin_transactions where description like '%Tami4 Oct');
        nov bigint := (select id from public.fin_transactions where description like '%Tami4 Nov');
        dec_ bigint := (select id from public.fin_transactions where description like '%Tami4 Dec');
        rm bigint := (select id from public.fin_transactions where description like '%roommate%');
begin
  perform public.fin_set_shared(oct, true); perform public.fin_set_my_share(oct, 24);
  perform public.fin_set_shared(nov, true); perform public.fin_set_my_share(nov, 24);
  perform public.fin_set_shared(dec_, true); perform public.fin_set_my_share(dec_, 24);
  perform public.fin_add_payback(rm, oct, null);
  perform public.fin_add_payback(rm, nov, null);
  perform public.fin_add_payback(rm, dec_, null);
  -- 100 split oldest first: 48, 48, then 4 to December
  assert (select paid_back from public.fin_transactions where id = oct) = 48, 'oct 48';
  assert (select paid_back from public.fin_transactions where id = nov) = 48, 'nov 48';
  assert (select paid_back from public.fin_transactions where id = dec_) = 4, 'dec 4';
  assert (select cardinality(payback_expense_ids) from public.fin_transactions where id = rm) = 3, '3 links';
  -- a set amount takes priority
  perform public.fin_add_payback(rm, dec_, 40);
  assert (select paid_back from public.fin_transactions where id = dec_) = 40, 'dec set 40';
  assert (select paid_back from public.fin_transactions where id = oct) = 48, 'oct still 48';
  assert (select paid_back from public.fin_transactions where id = nov) = 12, 'nov gets the rest';
  perform public.fin_remove_payback(rm, dec_);
  assert (select cardinality(payback_expense_ids) from public.fin_transactions where id = rm) = 2, '2 links';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
-- an aggregate suggestion, confirmed in one go
select finance.propose_marks(jsonb_build_array(jsonb_build_object('kind', 'payback',
  'transaction_id', (select id from finance.transactions where source_key = 't4'),
  'expense_ids', jsonb_build_array((select id from finance.transactions where source_key = 't1'),
                                   (select id from finance.transactions where source_key = 't3')),
  'amounts', jsonb_build_array(null, 30)))) as agg \gset
select 1 / (:agg = 1)::int as one_aggregate_suggestion;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', true);
do $$ begin
  perform public.fin_accept_suggestion((select id from public.fin_mark_suggestions where cardinality(expense_ids) = 2));
  assert (select paid_back from public.fin_transactions where description like '%Tami4 Dec') = 30, 'dec 30 from suggestion';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
-- Spreading a transaction over several months
insert into finance.transactions (account_id, source_key, txn_date, description, charged_amount, status)
select id, 'sp1', date '2026-11-20', 'SAMPLE electricity two months', -490.00, 'completed' from finance.accounts limit 1;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', true);
do $$
declare e bigint := (select id from public.fin_transactions where description like '%electricity two months');
begin
  perform public.fin_set_spread(e, 2);
  assert (select spread_months from public.fin_transactions where id = e) = 2, 'spread 2';
  assert (select spread_start from public.fin_transactions where id = e) = date '2026-11-01', 'starts in its month';
  assert (select spread_end from public.fin_transactions where id = e) = date '2026-12-01', 'ends a month later';
  perform public.fin_set_spread(e, 3, date '2026-10-15');
  assert (select spread_start from public.fin_transactions where id = e) = date '2026-10-01', 'start snaps to month';
  assert (select spread_end from public.fin_transactions where id = e) = date '2026-12-01', '3 months';
  perform public.fin_set_spread(e, null);
  assert (select spread_months from public.fin_transactions where id = e) is null, 'removed';
  perform public.fin_set_spread(e, 2);
end $$;
reset role;
-- anon sees no spreads
set local role anon;
do $$ begin
  perform 1 from finance.transaction_spreads;
  raise exception 'anon read spreads';
exception when insufficient_privilege then null;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
-- Claude suggests a spread; the owner confirms it
select set_config('request.jwt.claims', '', true);
insert into finance.transactions (account_id, source_key, txn_date, description, charged_amount, status)
select id, 'sp2', date '2026-12-06', 'SAMPLE water two months', -80.00, 'completed' from finance.accounts limit 1;
select finance.propose_marks(jsonb_build_array(
  jsonb_build_object('kind', 'spread', 'transaction_id', (select id from finance.transactions where source_key = 'sp2'),
                     'months', 2, 'start_month', '2026-11-01', 'reason', 'two months of water'),
  jsonb_build_object('kind', 'spread', 'transaction_id', (select id from finance.transactions where source_key = 'sp1'),
                     'months', 2, 'reason', 'already spread, skipped'),
  jsonb_build_object('kind', 'spread', 'transaction_id', (select id from finance.transactions where source_key = 'sp2'),
                     'months', 1, 'reason', 'bad months, skipped'))) as sp \gset
select 1 / (:sp = 1)::int as one_spread_suggestion;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', true);
do $$
declare w bigint := (select id from public.fin_transactions where description like '%water two months');
begin
  assert (select spread_months from public.fin_mark_suggestions where transaction_id = w) = 2, 'suggestion shows months';
  assert (select spread_months from public.fin_transactions where id = w) is null, 'not applied before confirm';
  perform public.fin_accept_suggestion((select id from public.fin_mark_suggestions where transaction_id = w));
  assert (select spread_months from public.fin_transactions where id = w) = 2, 'applied on confirm';
  assert (select spread_start from public.fin_transactions where id = w) = date '2026-11-01', 'start from suggestion';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
select 'ALL TESTS PASSED';
rollback;
