import { monthEnd, monthOf } from './dates';
import type { Basics, Budget, BudgetMonth, Category, FixedCost, Txn } from './types';

// Excluded categories (card bill payment, own transfers, savings) count as neither income nor spending,
// so a card purchase isn't counted twice. Uncategorized money goes by its sign.
// Ignored transactions and paybacks (incomes linked to a shared expense) count nowhere either.
export function countsAs(t: Txn, cats: Map<number, Category>): 'income' | 'expense' | 'excluded' {
  if (t.ignored || t.payback_for !== null) return 'excluded';
  const c = t.category_id !== null ? cats.get(t.category_id) : undefined;
  if (c?.kind === 'excluded') return 'excluded';
  return t.charged_amount >= 0 ? 'income' : 'expense';
}

// What a transaction costs or brings in: a shared expense counts net of what came back.
export const net = (t: Txn) => (t.shared ? t.charged_amount + t.paid_back : t.charged_amount);

// A shared expense's state: how much is still owed to the owner, if their share is set.
export function sharedStatus(t: Txn): { back: number; open: number | null; resolved: boolean } {
  const back = t.paid_back;
  if (t.my_share === null) return { back, open: null, resolved: false };
  const open = Math.max(0, -t.charged_amount - t.my_share - back);
  return { back, open, resolved: open < 0.005 };
}

export type Totals = { income: number; expense: number; total: number };

export function totals(txns: Txn[], cats: Map<number, Category>): Totals {
  let income = 0;
  let expense = 0;
  for (const t of txns) {
    const k = countsAs(t, cats);
    if (k === 'income') income += net(t);
    else if (k === 'expense') expense -= net(t);
  }
  return { income, expense, total: income - expense };
}

export function byDay(txns: Txn[]): Map<string, Txn[]> {
  const m = new Map<string, Txn[]>();
  for (const t of txns) {
    const list = m.get(t.effective_date) ?? [];
    list.push(t);
    m.set(t.effective_date, list);
  }
  return m;
}

export type Slice = { id: number | null; name: string; color: string; amount: number; count: number };
const UNCAT_COLOR = '#C9CDD4';

// Pie slices for spending (money out) or income (money in), by category, biggest first.
export function slices(txns: Txn[], cats: Map<number, Category>, side: 'income' | 'expense'): Slice[] {
  const m = new Map<number | null, Slice>();
  for (const t of txns) {
    if (countsAs(t, cats) !== side) continue;
    const c = t.category_id !== null ? cats.get(t.category_id) : undefined;
    const key = c ? c.id : null;
    const s = m.get(key) ?? { id: key, name: c?.name ?? 'Uncategorized', color: c?.color ?? UNCAT_COLOR, amount: 0, count: 0 };
    s.amount += side === 'expense' ? -net(t) : net(t);
    s.count += 1;
    m.set(key, s);
  }
  return [...m.values()].filter((s) => s.amount > 0.005).sort((a, b) => b.amount - a.amount);
}

// The plan in effect for a month: the latest saved month on or before it.
export function planFor(month: string, b: Basics): { plan: BudgetMonth | null; budgets: Budget[] } {
  const plan = [...b.budgetMonths].filter((m) => m.month <= month).sort((x, y) => (x.month < y.month ? 1 : -1))[0] ?? null;
  return { plan, budgets: plan ? b.budgets.filter((x) => x.month === plan.month) : [] };
}

export function activeFixedCosts(month: string, fixed: FixedCost[]): FixedCost[] {
  const end = monthEnd(month);
  return fixed.filter((f) => f.active_from <= end && (f.active_to === null || f.active_to >= month));
}

export type BudgetLine = { category: Category; budget: number; fixed: number; spent: number };

export type BudgetView = {
  plan: BudgetMonth | null;
  income: number;
  fixedTotal: number;
  categoryTotal: number;
  savings: number | null;
  unassigned: number;
  lines: BudgetLine[]; // every expense category with a budget, fixed costs or spending
  unbudgetedSpent: number; // spending in uncategorized
};

// Spent per category is net: refunds in a category reduce it.
export function budgetView(month: string, b: Basics, txns: Txn[]): BudgetView {
  const { plan, budgets } = planFor(month, b);
  const fixed = activeFixedCosts(month, b.fixedCosts);
  const cats = new Map(b.categories.map((c) => [c.id, c]));
  const spent = new Map<number, number>();
  let unbudgetedSpent = 0;
  for (const t of txns) {
    if (monthOf(t.effective_date) !== month) continue;
    if (t.ignored || t.payback_for !== null) continue;
    const c = t.category_id !== null ? cats.get(t.category_id) : undefined;
    if (!c) {
      if (t.charged_amount < 0) unbudgetedSpent -= net(t);
      continue;
    }
    if (c.kind !== 'expense') continue;
    spent.set(c.id, (spent.get(c.id) ?? 0) - net(t));
  }
  const lines: BudgetLine[] = b.categories
    .filter((c) => c.kind === 'expense')
    .map((c) => ({
      category: c,
      budget: budgets.find((x) => x.category_id === c.id)?.amount ?? 0,
      fixed: fixed.filter((f) => f.category_id === c.id).reduce((s, f) => s + f.amount, 0),
      spent: spent.get(c.id) ?? 0,
    }))
    .filter((l) => l.budget > 0 || l.fixed > 0 || Math.abs(l.spent) > 0.005);
  const fixedTotal = fixed.reduce((s, f) => s + f.amount, 0);
  const categoryTotal = budgets.reduce((s, x) => s + x.amount, 0);
  const income = plan?.net_income ?? 0;
  const savings = plan?.savings ?? null;
  return {
    plan,
    income,
    fixedTotal,
    categoryTotal,
    savings,
    unassigned: income - fixedTotal - categoryTotal - (savings ?? 0),
    lines,
    unbudgetedSpent,
  };
}
