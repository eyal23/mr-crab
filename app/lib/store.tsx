import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { demoApi } from './demoApi';
import { isConfigured, supabaseApi } from './supabaseApi';
import { counted } from './calc';
import type { Api, Basics, Category, MarkSuggestion, Txn } from './types';

// Demo mode: a build with EXPO_PUBLIC_DEMO=1, or a build with no Supabase settings.
export const isDemo = process.env.EXPO_PUBLIC_DEMO === '1' || !isConfigured;
export const api: Api = isDemo ? demoApi : supabaseApi;

type Store = {
  basics: Basics | null;
  error: string | null;
  version: number; // bumps after every change, so screens refetch
  cats: Map<number, Category>;
  reload: () => void;
  run: (fn: () => Promise<void>) => Promise<boolean>; // a change, then reload
  reviewCount: number;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [basics, setBasics] = useState<Basics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [reviewCount, setReviewCount] = useState(0);

  useEffect(() => {
    let live = true;
    Promise.all([api.basics(), api.reviewQueue(), api.suggestions()])
      .then(([b, q, sg]) => {
        if (!live) return;
        setBasics(b);
        setReviewCount(q.length + sg.length);
        setError(null);
      })
      .catch((e) => live && setError(String(e?.message ?? e)));
    return () => {
      live = false;
    };
  }, [version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const run = useCallback(
    async (fn: () => Promise<void>) => {
      try {
        await fn();
        reload();
        return true;
      } catch (e: any) {
        setError(String(e?.message ?? e));
        return false;
      }
    },
    [reload],
  );
  const cats = useMemo(() => new Map((basics?.categories ?? []).map((c) => [c.id, c])), [basics]);
  return <Ctx.Provider value={{ basics, error, version, cats, reload, run, reviewCount }}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider missing');
  return s;
}

// Transactions for a date range, refetched after every change.
// txns: real payments dated in the range (for lists). counted: what counts in the range, with spread
// transactions split into their monthly shares (for totals, stats and budget).
export function useTxns(from: string, to: string): { txns: Txn[] | null; counted: Txn[] | null; error: string | null } {
  const { version } = useStore();
  const [txns, setTxns] = useState<Txn[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api
      .transactions(from, to)
      .then((t) => live && (setTxns(t), setError(null)))
      .catch((e) => live && setError(String(e?.message ?? e)));
    return () => {
      live = false;
    };
  }, [from, to, version]);
  const inRange = useMemo(() => (txns ? txns.filter((t) => t.effective_date >= from && t.effective_date <= to) : null), [txns, from, to]);
  const cnt = useMemo(() => (txns ? counted(txns, from, to) : null), [txns, from, to]);
  return { txns: inRange, counted: cnt, error };
}

export function useReviewQueue(): Txn[] | null {
  const { version } = useStore();
  const [q, setQ] = useState<Txn[] | null>(null);
  useEffect(() => {
    let live = true;
    api.reviewQueue().then((t) => live && setQ(t)).catch(() => live && setQ([]));
    return () => {
      live = false;
    };
  }, [version]);
  return q;
}

// Claude's pending ignore / shared / payback suggestions, with the transactions they name.
export function useSuggestions(): { items: MarkSuggestion[]; txns: Map<number, Txn> } | null {
  const { version } = useStore();
  const [data, setData] = useState<{ items: MarkSuggestion[]; txns: Map<number, Txn> } | null>(null);
  useEffect(() => {
    let live = true;
    api
      .suggestions()
      .then(async (items) => {
        const ids = [...new Set(items.flatMap((s) => [s.transaction_id, ...(s.expense_ids ?? (s.expense_id !== null ? [s.expense_id] : []))]))];
        const txns = await api.transactionsByIds(ids);
        if (live) setData({ items, txns: new Map(txns.map((t) => [t.id, t])) });
      })
      .catch(() => live && setData({ items: [], txns: new Map() }));
    return () => {
      live = false;
    };
  }, [version]);
  return data;
}

// The month shown on Trans., Stats and Budget is shared, like Money Manager.
type MonthCtx = { month: string; setMonth: (m: string) => void };
const MCtx = createContext<MonthCtx | null>(null);
export function MonthProvider({ initial, children }: { initial: string; children: ReactNode }) {
  const [month, setMonth] = useState(initial);
  return <MCtx.Provider value={{ month, setMonth }}>{children}</MCtx.Provider>;
}
export function useMonth(): MonthCtx {
  const m = useContext(MCtx);
  if (!m) throw new Error('MonthProvider missing');
  return m;
}
