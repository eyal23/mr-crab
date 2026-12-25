// Demo mode: obviously fake sample transactions kept in memory, so the app can be tried with no
// sign-in and no real data. Nothing here is ever written to Supabase.
import { addMonths, dayStr, daysIn, monthEnd, monthOf, thisMonth, todayStr } from './dates';
import type { Account, Api, Basics, Budget, BudgetMonth, Category, FixedCost, MarkSuggestion, PaybackLink, Txn } from './types';

const CATS: [string, Category['kind'], string][] = [
  ['Food', 'expense', '#E8684A'], ['Home', 'expense', '#9270CA'], ['Transport', 'expense', '#5B8FF9'],
  ['Health and sport', 'expense', '#5AD8A6'], ['Subscriptions', 'expense', '#6DC8EC'], ['Shopping', 'expense', '#FF9D4D'],
  ['Travel', 'expense', '#269A99'], ['Going out', 'expense', '#F6BD16'], ['Gifts and other', 'expense', '#A0A7B4'],
  ['Income', 'income', '#2F6FED'],
  ['Card bill payment', 'excluded', '#8C8C8C'], ['Transfer between own accounts', 'excluded', '#B0B0B0'],
  ['Savings and investments', 'excluded', '#6B7A8F'],
];

function rng(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

function build() {
  const categories: Category[] = CATS.map(([name, kind, color], i) => ({ id: i + 1, name, parent: null, kind, color, sort: (i + 1) * 10 }));
  const cat = (n: string) => categories.find((c) => c.name === n)!.id;
  const accounts: Account[] = [
    { id: 1, company: 'sample', account_last4: '0000', label: 'Sample bank ••0000', balance: 18420.5, balance_at: new Date().toISOString() },
    { id: 2, company: 'sample', account_last4: '1111', label: 'Sample card ••1111', balance: null, balance_at: null },
  ];
  const start = addMonths(thisMonth(), -2);
  const plan: BudgetMonth = { month: start, net_income: 11230, savings: null, draft: true, note: 'Category amounts are draft estimates' };
  const amounts: [string, number][] = [
    ['Food', 2000], ['Going out', 600], ['Shopping', 500], ['Health and sport', 500], ['Subscriptions', 350], ['Transport', 300], ['Gifts and other', 300],
  ];
  const budgets: Budget[] = amounts.map(([n, a]) => ({ month: start, category_id: cat(n), amount: a }));
  const fixed: [string, number][] = [
    ['Rent', 3460], ['House keeping', 60], ['Arnona', 186], ['Water', 40], ['Electricity', 245], ['Tami4', 24], ['Internet', 40],
  ];
  const fixedCosts: FixedCost[] = fixed.map(([name, amount], i) => ({
    id: i + 1, name, amount, category_id: cat('Home'), active_from: start, active_to: null, sort: (i + 1) * 10,
  }));

  const r = rng(42);
  const links: { income_id: number; expense_id: number; amount: number | null }[] = [];
  const txns: Txn[] = [];
  const today = todayStr();
  const current = thisMonth();
  let id = 1;
  const add = (date: string, acc: number, desc: string, amount: number, category: string | null, extra: Partial<Txn> = {}) => {
    if (date > today) return;
    const recent = monthOf(date) === current;
    const proposed = category !== null && !(recent && r() < 0.12); // a few have no proposal yet
    const verified = !recent || r() < 0.35;
    const a = accounts.find((x) => x.id === acc)!;
    txns.push({
      id: id++, account_id: acc, company: a.company, account_label: a.label, account_last4: a.account_last4,
      txn_date: date, processed_date: null, effective_date: date, description: desc, memo: null,
      charged_amount: Math.round(amount * 100) / 100, original_amount: null, original_currency: null,
      installment_no: null, installment_total: null, status: date >= today ? 'pending' : 'completed', txn_type: 'normal',
      category_id: proposed ? cat(category!) : null,
      category_source: proposed ? (verified ? 'manual' : 'claude') : null,
      verified: proposed && verified, note: null,
      ignored: false, shared: false, payback_for: null, paid_back: 0, my_share: null, payback_expense_ids: null, spread_months: null, spread_start: null, spread_end: null, ...extra,
    });
  };
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];

  for (let m = 0; m < 3; m++) {
    const month = addMonths(start, m);
    const days = daysIn(month);
    add(dayStr(month, 1), 1, 'Rent (sample)', -3460, 'Home');
    add(dayStr(month, 3), 1, 'Arnona (sample)', -186, 'Home');
    add(dayStr(month, 5), 1, 'Electricity company (sample)', -245, 'Home');
    add(dayStr(month, 5), 1, 'Water (sample)', -40, 'Home');
    add(dayStr(month, 8), 1, 'Internet provider (sample)', -40, 'Home');
    add(dayStr(month, 9), 2, 'Tami4 (sample)', -24, 'Home');
    add(dayStr(month, 10), 1, 'Salary (sample)', 11230, 'Income');
    add(dayStr(month, 2), 1, 'Card bill (sample)', -(2800 + Math.round(r() * 900)), 'Card bill payment');
    add(dayStr(month, 15), 1, 'Transfer to savings (sample)', -1500, 'Savings and investments');
    add(dayStr(month, 6), 2, 'Music streaming (sample)', -21.9, 'Subscriptions');
    add(dayStr(month, 12), 2, 'Cloud storage (sample)', -9.9, 'Subscriptions');
    add(dayStr(month, 14), 2, 'AI assistant (sample)', -77, 'Subscriptions', { original_amount: -20, original_currency: 'USD' });
    add(dayStr(month, 20), 2, 'Running shoes (sample)', -150, 'Health and sport', { installment_no: m + 1, installment_total: 3 });
    for (let d = 1; d <= days; d++) {
      const date = dayStr(month, d);
      if (r() < 0.55) add(date, 2, pick(['Supermarket (sample)', 'Grocery shop (sample)', 'Bakery (sample)']), -(20 + r() * 180), 'Food');
      if (r() < 0.2) add(date, 2, pick(['Pizza place (sample)', 'Food delivery (sample)', 'Café (sample)']), -(35 + r() * 90), 'Food');
      if (r() < 0.12) add(date, 2, pick(['Bar (sample)', 'Cinema (sample)', 'Concert tickets (sample)']), -(40 + r() * 160), 'Going out');
      if (r() < 0.15) add(date, 2, pick(['Rav-Kav top-up (sample)', 'Taxi (sample)', 'Scooter rental (sample)']), -(10 + r() * 50), 'Transport');
      if (r() < 0.06) add(date, 2, pick(['Clothing store (sample)', 'Online shop (sample)', 'Home goods (sample)']), -(60 + r() * 300), 'Shopping');
      if (r() < 0.04) add(date, 2, 'Pharmacy (sample)', -(25 + r() * 80), 'Health and sport');
      if (r() < 0.03) add(date, 2, 'Gift shop (sample)', -(50 + r() * 150), 'Gifts and other');
      if (r() < 0.02) add(date, 2, 'Refund (sample)', 30 + r() * 100, 'Shopping');
    }
  }
  // A two-month electricity bill paid last month, spread over last month and this one.
  const prev = addMonths(current, -1);
  add(dayStr(prev, 12), 1, 'Electricity, 2 months (sample)', -490, 'Home', {
    verified: true, category_source: 'manual', spread_months: 2, spread_start: prev, spread_end: current,
  });
  // A shared dinner with two paybacks so far (one more friend still owes).
  const dinnerDay = dayStr(current, Math.max(1, Math.min(8, Number(today.slice(8, 10)))));
  add(dinnerDay, 2, 'Group dinner (sample)', -480, 'Going out', { shared: true, my_share: 120, verified: true, category_source: 'manual' });
  const dinner = txns[txns.length - 1];
  for (const who of ['A', 'B']) {
    add(dinnerDay, 1, `Bit from friend ${who} (sample)`, 120, 'Income');
    if (dinner) links.push({ income_id: txns[txns.length - 1].id, expense_id: dinner.id, amount: null });
  }
  add(dayStr(current, 1), 2, 'Bank fee refund test (sample)', -3, 'Gifts and other', { ignored: true });
  // Two suggestions: a third friend's payback for the dinner, and a duplicate to ignore.
  add(dinnerDay, 1, 'Bit from friend C (sample)', 120, 'Income');
  const friendC = txns[txns.length - 1];
  add(dinnerDay, 2, 'Duplicate charge (sample)', -480, 'Going out');
  const dup = txns[txns.length - 1];
  const suggestions: MarkSuggestion[] = [];
  if (dinner && friendC)
    suggestions.push({ id: 1, kind: 'payback', transaction_id: friendC.id, expense_id: dinner.id, expense_ids: [dinner.id], amounts: null, my_share: null, reason: 'Bit from a friend the same day as the group dinner' });
  if (dup) suggestions.push({ id: 2, kind: 'ignore', transaction_id: dup.id, expense_id: null, expense_ids: null, amounts: null, my_share: null, reason: 'Same amount and day as the group dinner; looks like a duplicate' });
  // A suggestion to spread last month's water bill over that month and this one.
  const water = txns.find((x) => x.description === 'Water (sample)' && monthOf(x.effective_date) === prev);
  if (water)
    suggestions.push({ id: 3, kind: 'spread', transaction_id: water.id, expense_id: null, expense_ids: null, amounts: null, my_share: null, spread_months: 2, spread_start: prev, reason: 'Sample: a bill that covers two months' });
  txns.sort((a, b) => (a.effective_date < b.effective_date ? 1 : a.effective_date > b.effective_date ? -1 : b.id - a.id));
  return { categories, accounts, budgetMonths: [plan], budgets, fixedCosts, scrapeRuns: [], txns, suggestions, links };
}

const db = build();
recompute();

// Same rule as the database: set amounts first, then each income's rest goes to its expenses oldest
// first, up to what's owed on each; the newest one takes any leftover.
function allocations(): PaybackLink[] {
  const byId = new Map(db.txns.map((t) => [t.id, t]));
  const setOnExpense = new Map<number, number>();
  const setOnIncome = new Map<number, number>();
  for (const l of db.links)
    if (l.amount !== null) {
      setOnExpense.set(l.expense_id, (setOnExpense.get(l.expense_id) ?? 0) + l.amount);
      setOnIncome.set(l.income_id, (setOnIncome.get(l.income_id) ?? 0) + l.amount);
    }
  const out: PaybackLink[] = db.links.filter((l) => l.amount !== null).map((l) => ({ ...l, applied: l.amount! }));
  const incomes = [...new Set(db.links.filter((l) => l.amount === null).map((l) => l.income_id))];
  for (const inc of incomes) {
    const auto = db.links
      .filter((l) => l.income_id === inc && l.amount === null)
      .sort((a, b) => (byId.get(a.expense_id)!.txn_date < byId.get(b.expense_id)!.txn_date ? -1 : 1) || a.expense_id - b.expense_id);
    let remaining = Math.max(0, (byId.get(inc)?.charged_amount ?? 0) - (setOnIncome.get(inc) ?? 0));
    auto.forEach((l, i) => {
      const e = byId.get(l.expense_id)!;
      const need = Math.max(0, -e.charged_amount - (e.my_share ?? 0) - (setOnExpense.get(e.id) ?? 0));
      let applied = Math.min(need, remaining);
      remaining -= applied;
      if (i === auto.length - 1) {
        applied += remaining;
        remaining = 0;
      }
      out.push({ ...l, applied });
    });
  }
  return out;
}

function recompute() {
  const alloc = allocations();
  for (const t of db.txns) {
    const asIncome = db.links.filter((l) => l.income_id === t.id).map((l) => l.expense_id).sort((a, b) => a - b);
    t.payback_expense_ids = asIncome.length ? asIncome : null;
    t.payback_for = asIncome.length ? asIncome[0] : null;
    t.paid_back = alloc.filter((a) => a.expense_id === t.id).reduce((s, a) => s + a.applied, 0);
  }
}
const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const wait = () => new Promise((r) => setTimeout(r, 120));

export const demoApi: Api = {
  async basics(): Promise<Basics> {
    await wait();
    const { txns: _t, suggestions: _s, links: _l, ...rest } = db;
    return copy(rest);
  },
  async transactions(from, to) {
    await wait();
    const first = monthOf(from);
    return copy(
      db.txns.filter(
        (t) => (t.effective_date >= from && t.effective_date <= to) || (t.spread_start !== null && t.spread_end !== null && t.spread_start <= to && t.spread_end >= first),
      ),
    );
  },
  async reviewQueue() {
    await wait();
    return copy(db.txns.filter((t) => !t.verified && !t.ignored && t.payback_for === null));
  },
  async transaction(id) {
    return copy(db.txns.find((t) => t.id === id) ?? null);
  },
  async transactionsByIds(ids) {
    return copy(db.txns.filter((t) => ids.includes(t.id)));
  },
  async suggestions() {
    return copy(db.suggestions);
  },
  async acceptSuggestion(id) {
    const s = db.suggestions.find((x) => x.id === id);
    if (!s) return;
    if (s.kind === 'ignore') await demoApi.setIgnored(s.transaction_id, true);
    else if (s.kind === 'spread') await demoApi.setSpread(s.transaction_id, s.spread_months ?? null, s.spread_start ?? null);
    else if (s.kind === 'shared') {
      await demoApi.setShared(s.transaction_id, true);
      if (s.my_share !== null) await demoApi.setMyShare(s.transaction_id, s.my_share);
    } else {
      const ids = s.expense_ids ?? (s.expense_id !== null ? [s.expense_id] : []);
      for (const [i, eid] of ids.entries()) {
        const e = db.txns.find((x) => x.id === eid);
        if (e && !e.shared) await demoApi.setShared(e.id, true);
        await demoApi.addPayback(s.transaction_id, eid, s.amounts?.[i] ?? null);
      }
    }
    db.suggestions = db.suggestions.filter((x) => x.id !== id);
  },
  async dismissSuggestion(id) {
    db.suggestions = db.suggestions.filter((x) => x.id !== id);
  },
  async confirmCategory(id) {
    const t = db.txns.find((x) => x.id === id);
    if (t && t.category_id !== null) t.verified = true;
  },
  async setCategory(id, category, note = null) {
    const t = db.txns.find((x) => x.id === id);
    if (!t) return;
    t.category_id = category;
    t.category_source = category === null ? null : 'manual';
    t.verified = category !== null;
    if (note !== null) t.note = note;
  },
  async setSpread(id, months, start = null) {
    const t = db.txns.find((x) => x.id === id);
    if (!t) return;
    if (!months || months < 2) {
      t.spread_months = t.spread_start = t.spread_end = null;
      return;
    }
    t.spread_months = months;
    t.spread_start = monthOf(start ?? t.effective_date);
    t.spread_end = addMonths(t.spread_start, months - 1);
  },
  async setIgnored(id, ignored) {
    const t = db.txns.find((x) => x.id === id);
    if (t) t.ignored = ignored;
  },
  async setShared(id, shared) {
    const t = db.txns.find((x) => x.id === id);
    if (!t || (shared && t.charged_amount >= 0)) throw new Error('only an expense can be shared');
    t.shared = shared;
    if (!shared) {
      db.links = db.links.filter((l) => l.expense_id !== id);
      t.my_share = null;
    }
    recompute();
  },
  async setMyShare(id, myShare) {
    const t = db.txns.find((x) => x.id === id);
    if (t) t.my_share = myShare;
    recompute();
  },
  async linkPayback(income, expense) {
    if (expense === null) {
      db.links = db.links.filter((l) => l.income_id !== income);
      recompute();
    } else await demoApi.addPayback(income, expense, null);
  },
  async paybackLinks(id) {
    return copy(allocations().filter((l) => l.income_id === id || l.expense_id === id));
  },
  async addPayback(income, expense, amount) {
    const e = db.txns.find((x) => x.id === expense);
    if (!e?.shared) throw new Error('mark the expense as shared first');
    db.links = db.links.filter((l) => !(l.income_id === income && l.expense_id === expense));
    db.links.push({ income_id: income, expense_id: expense, amount });
    recompute();
  },
  async removePayback(income, expense) {
    db.links = db.links.filter((l) => !(l.income_id === income && l.expense_id === expense));
    recompute();
  },
  async saveCategory(c) {
    if (c.id === null) {
      const id = Math.max(0, ...db.categories.map((x) => x.id)) + 1;
      db.categories.push({ id, name: c.name, parent: null, kind: c.kind, color: c.color, sort: 100 });
    } else Object.assign(db.categories.find((x) => x.id === c.id)!, { name: c.name, kind: c.kind, color: c.color });
  },
  async deleteCategory(id) {
    db.categories = db.categories.filter((c) => c.id !== id);
    db.budgets = db.budgets.filter((b) => b.category_id !== id);
    for (const t of db.txns) if (t.category_id === id) Object.assign(t, { category_id: null, category_source: null, verified: false });
  },
  async savePlan(month, netIncome, savings, draft, amounts) {
    db.budgetMonths = db.budgetMonths.filter((m) => m.month !== month);
    db.budgetMonths.push({ month, net_income: netIncome, savings, draft, note: null });
    db.budgetMonths.sort((a, b) => (a.month < b.month ? -1 : 1));
    db.budgets = db.budgets.filter((b) => b.month !== month);
    for (const [k, v] of Object.entries(amounts)) if (v > 0) db.budgets.push({ month, category_id: Number(k), amount: v });
  },
  async saveFixedCost(f) {
    if (f.id === null) {
      const id = Math.max(0, ...db.fixedCosts.map((x) => x.id)) + 1;
      db.fixedCosts.push({ id, name: f.name, amount: f.amount, category_id: f.category_id, active_from: thisMonth(), active_to: null, sort: 100 });
    } else Object.assign(db.fixedCosts.find((x) => x.id === f.id)!, { name: f.name, amount: f.amount, category_id: f.category_id });
  },
  async endFixedCost(id) {
    const f = db.fixedCosts.find((x) => x.id === id);
    if (f) f.active_to = monthEnd(addMonths(thisMonth(), -1)); // ends at the end of last month
  },
};
