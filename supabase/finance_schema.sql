-- The finance schema as first applied (2026-12-19, migration finance_schema_v1), kept so the app tests can
-- build it on a plain Postgres. The scraper owns accounts, transactions and scrape_runs.
-- Stand-ins for Supabase built-ins so the script runs on plain Postgres
do $$ begin
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
end $$;

create schema if not exists finance;            -- not exposed to the Data API
revoke all on schema finance from public, anon, authenticated;

create table finance.accounts (
  id            bigint generated always as identity primary key,
  company       text not null,                 -- e.g. 'hapoalim', 'max'
  account_last4 text not null check (account_last4 ~ '^[0-9A-Za-z]{1,4}$'),
  label         text,
  balance       numeric(14,2),
  balance_at    timestamptz,
  unique (company, account_last4)
);

create table finance.transactions (
  id               bigint generated always as identity primary key,
  account_id       bigint not null references finance.accounts(id),
  source_key       text not null,              -- bank identifier, or a hash of stable fields
  txn_date         date not null,
  processed_date   date,
  description      text not null,
  memo             text,
  charged_amount   numeric(14,2) not null,
  original_amount  numeric(14,2),
  original_currency text,
  installment_no   int,
  installment_total int,
  status           text not null check (status in ('completed','pending')),
  txn_type         text,
  first_seen_at    timestamptz not null default now(),
  last_seen_at     timestamptz not null default now(),
  unique (account_id, source_key)
);
create index on finance.transactions (txn_date);

create table finance.scrape_runs (
  id          bigint generated always as identity primary key,
  company     text not null,
  started_at  timestamptz not null default now(),
  ok          boolean not null,
  error_type  text,                            -- e.g. INVALID_PASSWORD; never the message text
  txn_count   int
);

-- Owned by you (and later the app); the scraper never touches these
create table finance.categories (
  id     bigint generated always as identity primary key,
  name   text not null unique,
  parent bigint references finance.categories(id)
);
create table finance.category_rules (
  id          bigint generated always as identity primary key,
  pattern     text not null,                   -- matched against description
  category_id bigint not null references finance.categories(id),
  priority    int not null default 100
);
create table finance.transaction_categories (
  transaction_id bigint primary key references finance.transactions(id) on delete cascade,
  category_id    bigint not null references finance.categories(id),
  source         text not null check (source in ('rule','manual','claude')),
  note           text
);
create table finance.budgets (
  month       date not null check (extract(day from month) = 1),
  category_id bigint not null references finance.categories(id),
  amount      numeric(14,2) not null,
  primary key (month, category_id)
);

-- Least-privilege writer used only by the VM
create role scraper_writer login password 'set-in-secret-manager-not-here';
grant usage on schema finance to scraper_writer;
grant select, insert (company, account_last4, label, balance, balance_at),
      update (balance, balance_at) on finance.accounts to scraper_writer;
grant select,
      insert (account_id, source_key, txn_date, processed_date, description, memo, charged_amount,
              original_amount, original_currency, installment_no, installment_total, status, txn_type, last_seen_at),
      update (txn_date, processed_date, description, memo, charged_amount, original_amount, original_currency,
              installment_no, installment_total, status, txn_type, last_seen_at),
      delete on finance.transactions to scraper_writer;
grant insert (company, ok, error_type, txn_count) on finance.scrape_runs to scraper_writer;

-- RLS: on everywhere; the writer may only delete rows that are still pending
alter table finance.accounts enable row level security;
alter table finance.transactions enable row level security;
alter table finance.scrape_runs enable row level security;
alter table finance.categories enable row level security;
alter table finance.category_rules enable row level security;
alter table finance.transaction_categories enable row level security;
alter table finance.budgets enable row level security;
create policy writer_all on finance.accounts to scraper_writer using (true) with check (true);
create policy writer_rw on finance.transactions for select to scraper_writer using (true);
create policy writer_ins on finance.transactions for insert to scraper_writer with check (true);
create policy writer_upd on finance.transactions for update to scraper_writer using (true) with check (true);
create policy writer_del_pending on finance.transactions for delete to scraper_writer using (status = 'pending');
create policy writer_log on finance.scrape_runs for insert to scraper_writer with check (true);
