import { monthOf } from './dates';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import type { Api, Basics, MarkSuggestion, PaybackLink, Txn } from './types';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const isConfigured = Boolean(url && key);

// The publishable key is meant to ship in the app: every finance table is behind RLS and only the
// owner's signed-in account can read it. Never put the service role key here.
export const supabase = createClient(url ?? 'http://localhost', key ?? 'missing', {
  auth: {
    storage: typeof localStorage === 'undefined' ? undefined : localStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: Platform.OS === 'web',
  },
});

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

function txn(r: Record<string, unknown>): Txn {
  return {
    ...(r as unknown as Txn),
    charged_amount: Number(r.charged_amount),
    original_amount: num(r.original_amount),
    paid_back: Number(r.paid_back ?? 0),
    my_share: num(r.my_share),
    ignored: Boolean(r.ignored),
    shared: Boolean(r.shared),
    payback_for: num(r.payback_for),
    payback_expense_ids: Array.isArray(r.payback_expense_ids) ? (r.payback_expense_ids as unknown[]).map(Number) : null,
    spread_months: num(r.spread_months),
    spread_start: (r.spread_start as string | null) ?? null,
    spread_end: (r.spread_end as string | null) ?? null,
  };
}

// The budget plan tables come from a separate migration; until it is applied, treat them as empty
// instead of failing the whole app.
function optional<T>(res: { data: T[] | null; error: { message: string } | null }): T[] {
  if (res.error && /schema cache|does not exist/i.test(res.error.message)) return [];
  return check(res);
}

const TXN_COLS =
  'id,account_id,company,account_label,account_last4,txn_date,processed_date,effective_date,description,memo,charged_amount,original_amount,original_currency,installment_no,installment_total,status,txn_type,category_id,category_source,verified,note,ignored,shared,payback_for,paid_back,my_share,payback_expense_ids,spread_months,spread_start,spread_end';

export const supabaseApi: Api = {
  async basics(): Promise<Basics> {
    const [categories, accounts, budgetMonths, budgets, fixedCosts, scrapeRuns] = await Promise.all([
      supabase.from('fin_categories').select('*').order('sort').order('name'),
      supabase.from('fin_accounts').select('*').order('company'),
      supabase.from('fin_budget_months').select('*').order('month'),
      supabase.from('fin_budgets').select('*'),
      supabase.from('fin_fixed_costs').select('*').order('sort').order('id'),
      supabase.from('fin_scrape_runs').select('*').order('started_at', { ascending: false }).limit(50),
    ]);
    return {
      categories: check(categories),
      accounts: check(accounts).map((a: any) => ({ ...a, balance: num(a.balance) })),
      budgetMonths: optional<any>(budgetMonths).map((m: any) => ({ ...m, net_income: Number(m.net_income), savings: num(m.savings) })),
      budgets: check(budgets).map((b: any) => ({ ...b, amount: Number(b.amount) })),
      fixedCosts: optional<any>(fixedCosts).map((f: any) => ({ ...f, amount: Number(f.amount) })),
      scrapeRuns: check(scrapeRuns),
    };
  },
  async transactions(from, to) {
    // Supabase returns at most 1000 rows per request, so read long ranges page by page.
    const page = async () => {
      const out: any[] = [];
      for (let start = 0; start < 20000; start += 1000) {
        const rows = check(
          await supabase
            .from('fin_transactions')
            .select(TXN_COLS)
            .gte('effective_date', from)
            .lte('effective_date', to)
            .order('effective_date', { ascending: false })
            .order('id', { ascending: false })
            .range(start, start + 999),
        ) as any[];
        out.push(...rows);
        if (rows.length < 1000) break;
      }
      return { data: out, error: null };
    };
    const [inRange, spread] = await Promise.all([
      page(),
      // Spread transactions paid outside the range that still count in it.
      supabase.from('fin_transactions').select(TXN_COLS).not('spread_months', 'is', null).lte('spread_start', to).gte('spread_end', monthOf(from)).limit(1000),
    ]);
    const rows = (check(inRange) as any[]).map(txn);
    const seen = new Set(rows.map((t) => t.id));
    const extra = (optional<any>(spread as any) as any[]).map(txn).filter((t) => !seen.has(t.id));
    return [...rows, ...extra];
  },
  async reviewQueue() {
    const rows = check(
      await supabase
        .from('fin_transactions')
        .select(TXN_COLS)
        .eq('verified', false)
        .eq('ignored', false)
        .is('payback_for', null)
        .order('effective_date', { ascending: false })
        .order('id', { ascending: false })
        .limit(1000),
    );
    return (rows as any[]).map(txn);
  },
  async transaction(id) {
    const rows = check(await supabase.from('fin_transactions').select(TXN_COLS).eq('id', id).limit(1));
    return (rows as any[]).length ? txn((rows as any[])[0]) : null;
  },
  async transactionsByIds(ids) {
    if (!ids.length) return [];
    const rows = check(await supabase.from('fin_transactions').select(TXN_COLS).in('id', ids));
    return (rows as any[]).map(txn);
  },
  async suggestions() {
    const res = await supabase.from('fin_mark_suggestions').select('*').order('created_at', { ascending: false }).limit(500);
    return optional<any>(res).map(
      (r): MarkSuggestion => ({
        ...r,
        my_share: num(r.my_share),
        expense_id: num(r.expense_id),
        expense_ids: Array.isArray(r.expense_ids) ? r.expense_ids.map(Number) : r.expense_id != null ? [Number(r.expense_id)] : null,
        amounts: Array.isArray(r.amounts) ? r.amounts.map((a: unknown) => (a === null ? null : Number(a))) : null,
        spread_months: num(r.spread_months),
        spread_start: r.spread_start ?? null,
      }),
    );
  },
  async acceptSuggestion(id) {
    check(await supabase.rpc('fin_accept_suggestion', { p_id: id }));
  },
  async dismissSuggestion(id) {
    check(await supabase.rpc('fin_dismiss_suggestion', { p_id: id }));
  },
  async confirmCategory(id) {
    check(await supabase.rpc('fin_confirm_category', { p_transaction: id }));
  },
  async setCategory(id, category, note = null) {
    check(await supabase.rpc('fin_set_category', { p_transaction: id, p_category: category, p_note: note }));
  },
  async setIgnored(id, ignored) {
    check(await supabase.rpc('fin_set_ignored', { p_transaction: id, p_ignored: ignored }));
  },
  async setShared(id, shared) {
    check(await supabase.rpc('fin_set_shared', { p_transaction: id, p_shared: shared }));
  },
  async setMyShare(id, myShare) {
    check(await supabase.rpc('fin_set_my_share', { p_transaction: id, p_my_share: myShare }));
  },
  async linkPayback(income, expense) {
    check(await supabase.rpc('fin_link_payback', { p_income: income, p_expense: expense }));
  },
  async paybackLinks(id) {
    const rows = check(await supabase.from('fin_paybacks').select('*').or(`income_id.eq.${id},expense_id.eq.${id}`));
    return (rows as any[]).map((r): PaybackLink => ({ income_id: Number(r.income_id), expense_id: Number(r.expense_id), amount: num(r.amount), applied: Number(r.applied) }));
  },
  async addPayback(income, expense, amount) {
    check(await supabase.rpc('fin_add_payback', { p_income: income, p_expense: expense, p_amount: amount }));
  },
  async removePayback(income, expense) {
    check(await supabase.rpc('fin_remove_payback', { p_income: income, p_expense: expense }));
  },
  async setSpread(id, months, start = null) {
    check(await supabase.rpc('fin_set_spread', { p_transaction: id, p_months: months, p_start: start }));
  },
  async saveCategory(c) {
    check(await supabase.rpc('fin_save_category', { p_id: c.id, p_name: c.name, p_parent: null, p_kind: c.kind, p_color: c.color }));
  },
  async deleteCategory(id) {
    check(await supabase.rpc('fin_delete_category', { p_id: id }));
  },
  async savePlan(month, netIncome, savings, draft, amounts) {
    check(
      await supabase.rpc('fin_save_plan', { p_month: month, p_net_income: netIncome, p_savings: savings, p_draft: draft, p_amounts: amounts }),
    );
  },
  async saveFixedCost(f) {
    check(await supabase.rpc('fin_save_fixed_cost', { p_id: f.id, p_name: f.name, p_amount: f.amount, p_category: f.category_id }));
  },
  async endFixedCost(id) {
    check(await supabase.rpc('fin_end_fixed_cost', { p_id: id }));
  },
};
