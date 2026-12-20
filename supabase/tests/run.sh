#!/bin/sh
# Runs the finance schema, the app migrations and the access tests on a throwaway local Postgres DB.
# Usage: PGHOST=... PGPORT=... PGUSER=postgres supabase/tests/run.sh path/to/finance-schema.sql
set -e
here=$(dirname "$0")
psql -v ON_ERROR_STOP=1 -q -c "drop database if exists money_pal_test" -c "drop role if exists scraper_writer" -c "create database money_pal_test"
export PGDATABASE=money_pal_test
psql -v ON_ERROR_STOP=1 -q -f "$here/stubs.sql"
psql -v ON_ERROR_STOP=1 -q -f "$1"
for f in "$here"/../migrations/*.sql; do psql -v ON_ERROR_STOP=1 -q -f "$f"; done
psql -v ON_ERROR_STOP=1 -q -f "$here/app_access.test.sql"
