export type Kind = 'expense' | 'income' | 'excluded';

export type Category = { id: number; name: string; parent: number | null; kind: Kind; color: string | null; sort: number };

export type Account = {
  id: number;
  company: string;
  account_last4: string;
  label: string | null;
  balance: number | null;
  balance_at: string | null;
};

export type Txn = {
  id: number;
  account_id: number;
  company: string;
  account_label: string | null;
  account_last4: string;
  txn_date: string; // YYYY-MM-DD
  processed_date: string | null;
  effective_date: string; // the day it counts on (installments: the charge date)
  description: string;
  memo: string | null;
  charged_amount: number; // negative = money out
  original_amount: number | null;
  original_currency: string | null;
  installment_no: number | null;
  installment_total: number | null;
  status: 'completed' | 'pending';
  txn_type: string | null;
  category_id: number | null;
  category_source: 'rule' | 'manual' | 'claude' | null;
  verified: boolean;
  note: string | null;
  ignored: boolean; // shows in lists, counts nowhere
  shared: boolean; // an expense paid for others
  payback_for: number | null; // this income pays back that shared expense
  paid_back: number; // for a shared expense: total of its linked paybacks
  my_share: number | null; // for a shared expense: the owner's own part, if set
  payback_expense_ids: number[] | null; // for a payback: every shared expense it pays back
  spread_months: number | null; // counts evenly over this many months, from spread_start
  spread_start: string | null; // YYYY-MM-01
  spread_end: string | null; // YYYY-MM-01, last month of the spread
  portion?: { n: number; of: number; month: string; full: number }; // this month's share of a spread transaction
};

// One link between a payback (income) and a shared expense. amount null = split automatically;
// applied = how much of the income goes to this expense.
export type PaybackLink = { income_id: number; expense_id: number; amount: number | null; applied: number };

export type BudgetMonth = { month: string; net_income: number; savings: number | null; draft: boolean; note: string | null };
export type Budget = { month: string; category_id: number; amount: number };
export type FixedCost = {
  id: number;
  name: string;
  amount: number;
  category_id: number | null;
  active_from: string;
  active_to: string | null;
  sort: number;
};
export type ScrapeRun = { id: number; company: string; started_at: string; ok: boolean; error_type: string | null; txn_count: number | null };

export type Basics = {
  categories: Category[];
  accounts: Account[];
  budgetMonths: BudgetMonth[];
  budgets: Budget[];
  fixedCosts: FixedCost[];
  scrapeRuns: ScrapeRun[];
};

// Claude's suggestion to ignore a transaction, mark an expense shared, or link a payback to one.
export type MarkSuggestion = {
  id: number;
  kind: 'ignore' | 'shared' | 'payback' | 'spread';
  transaction_id: number;
  expense_id: number | null;
  expense_ids: number[] | null;
  amounts: (number | null)[] | null;
  my_share: number | null;
  spread_months?: number | null; // spread: how many months
  spread_start?: string | null; // spread: first month, YYYY-MM-01
  reason: string | null;
};

// Everything the screens need from a data source: Supabase (real) or demo (fake, in memory).
export interface Api {
  basics(): Promise<Basics>;
  transactions(from: string, to: string): Promise<Txn[]>; // by effective_date, inclusive, plus spread ones that reach into the range
  reviewQueue(): Promise<Txn[]>; // not yet verified
  transaction(id: number): Promise<Txn | null>;
  transactionsByIds(ids: number[]): Promise<Txn[]>;
  suggestions(): Promise<MarkSuggestion[]>;
  acceptSuggestion(id: number): Promise<void>;
  dismissSuggestion(id: number): Promise<void>;
  confirmCategory(txn: number): Promise<void>;
  setCategory(txn: number, category: number | null, note?: string | null): Promise<void>;
  setIgnored(txn: number, ignored: boolean): Promise<void>;
  setShared(txn: number, shared: boolean): Promise<void>;
  setMyShare(txn: number, myShare: number | null): Promise<void>;
  linkPayback(income: number, expense: number | null): Promise<void>;
  paybackLinks(txn: number): Promise<PaybackLink[]>; // links where txn is the income or the expense
  addPayback(income: number, expense: number, amount: number | null): Promise<void>;
  removePayback(income: number, expense: number): Promise<void>;
  setSpread(txn: number, months: number | null, start?: string | null): Promise<void>;
  saveCategory(c: { id: number | null; name: string; kind: Kind; color: string | null }): Promise<void>;
  deleteCategory(id: number): Promise<void>;
  savePlan(month: string, netIncome: number, savings: number | null, draft: boolean, amounts: Record<number, number>): Promise<void>;
  saveFixedCost(f: { id: number | null; name: string; amount: number; category_id: number | null }): Promise<void>;
  endFixedCost(id: number): Promise<void>;
}
