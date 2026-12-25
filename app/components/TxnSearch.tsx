import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { Dot, Empty, ErrorText, TxnRow } from '@/components/ui';
import { byDay, countsAs, totals } from '@/lib/calc';
import { addMonths, dateLabel, thisMonth, todayStr } from '@/lib/dates';
import { accountName } from '@/lib/format';
import { api, useStore } from '@/lib/store';
import { useC } from '@/lib/theme';
import type { Category, Txn } from '@/lib/types';

type Side = 'all' | 'expense' | 'income';
type Period = 'all' | '3m' | '12m' | 'year';
const PAGE = 150;

export type Search = ReturnType<typeof useTxnSearch>;

// Search and filter every transaction, across all history: text, money in or out, period,
// categories and accounts. Active once there is text or a filter; history is read only then.
export function useTxnSearch() {
  const { cats, version } = useStore();
  const [all, setAll] = useState<Txn[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [side, setSide] = useState<Side>('all');
  const [period, setPeriod] = useState<Period>('all');
  const [catIds, setCatIds] = useState<Set<number | 'none'>>(new Set());
  const [accIds, setAccIds] = useState<Set<number>>(new Set());
  const [limit, setLimit] = useState(PAGE);
  const nFilters = (side !== 'all' ? 1 : 0) + (period !== 'all' ? 1 : 0) + catIds.size + accIds.size;
  const active = q.trim().length > 0 || nFilters > 0;

  useEffect(() => {
    if (!active) return;
    let live = true;
    api
      .transactions('2000-01-01', todayStr())
      .then((t) => live && (setAll(t.filter((x) => x.effective_date <= todayStr())), setError(null)))
      .catch((e) => live && setError(String(e?.message ?? e)));
    return () => {
      live = false;
    };
  }, [active, version]);
  useEffect(() => setLimit(PAGE), [q, side, period, catIds, accIds]);

  const results = useMemo(() => {
    if (!all || !active) return null;
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const from = period === '3m' ? addMonths(thisMonth(), -2) : period === '12m' ? addMonths(thisMonth(), -11) : period === 'year' ? `${todayStr().slice(0, 4)}-01-01` : null;
    return all
      .filter((t) => {
        if (from && t.effective_date < from) return false;
        if (side === 'expense' && t.charged_amount >= 0) return false;
        if (side === 'income' && t.charged_amount < 0) return false;
        if (catIds.size && !catIds.has(t.category_id ?? 'none')) return false;
        if (accIds.size && !accIds.has(t.account_id)) return false;
        if (!words.length) return true;
        const c = t.category_id !== null ? cats.get(t.category_id) : undefined;
        const hay = [
          t.description, t.memo, t.note, c?.name, t.company, t.account_label, t.account_last4,
          String(Math.abs(t.charged_amount)), t.original_amount !== null ? String(Math.abs(t.original_amount)) : null, t.original_currency,
        ].filter(Boolean).join(' ').toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .sort((a, b) => (a.effective_date < b.effective_date ? 1 : a.effective_date > b.effective_date ? -1 : b.id - a.id));
  }, [all, active, q, side, period, catIds, accIds, cats]);
  const sum = useMemo(() => totals(results ?? [], cats), [results, cats]);
  const clear = () => (setQ(''), setSide('all'), setPeriod('all'), setCatIds(new Set()), setAccIds(new Set()));
  return { q, setQ, side, setSide, period, setPeriod, catIds, setCatIds, accIds, setAccIds, limit, setLimit, nFilters, active, results, sum, error, clear };
}

// The search box and the Filters button, with the filter choices under them when open.
export function SearchBar({ s }: { s: Search }) {
  const C = useC();
  const { basics } = useStore();
  const [open, setOpen] = useState(false);
  const toggle = <T,>(set: Set<T>, v: T, put: (x: Set<T>) => void) => {
    const n = new Set(set);
    if (n.has(v)) n.delete(v);
    else n.add(v);
    put(n);
  };
  const chip = (key: string, label: string, on: boolean, onPress: () => void, color?: string | null) => (
    <Pressable
      key={key}
      onPress={onPress}
      style={{
        flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 11, borderRadius: 16, margin: 3,
        backgroundColor: on ? C.accentSoft : C.chip, borderWidth: 1, borderColor: on ? C.accent : 'transparent',
      }}>
      {color ? <View style={{ marginRight: 6 }}><Dot color={color} size={8} /></View> : null}
      <Text style={{ color: on ? C.text : C.textDim, fontSize: 13, fontWeight: on ? '700' : '500' }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4, backgroundColor: C.bg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <TextInput
          value={s.q}
          onChangeText={s.setQ}
          placeholder="Search all transactions"
          placeholderTextColor={C.textFaint}
          autoCorrect={false}
          style={{ flex: 1, backgroundColor: C.card, color: C.text, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15, borderWidth: 0.5, borderColor: C.border }}
        />
        <Pressable
          onPress={() => setOpen((v) => !v)}
          style={{ marginLeft: 8, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, backgroundColor: s.nFilters || open ? C.accentSoft : C.card, borderWidth: 0.5, borderColor: s.nFilters ? C.accent : C.border }}>
          <Text style={{ color: s.nFilters ? C.accent : C.text, fontWeight: '700' }}>{s.nFilters ? `Filters (${s.nFilters})` : 'Filters'}</Text>
        </Pressable>
      </View>
      {open ? (
        <ScrollView style={{ maxHeight: 300 }} contentContainerStyle={{ paddingVertical: 6 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {chip('s-all', 'All', s.side === 'all', () => s.setSide('all'))}
            {chip('s-exp', 'Expenses', s.side === 'expense', () => s.setSide('expense'))}
            {chip('s-inc', 'Income', s.side === 'income', () => s.setSide('income'))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 }}>
            {chip('p-all', 'Any time', s.period === 'all', () => s.setPeriod('all'))}
            {chip('p-3m', 'Last 3 months', s.period === '3m', () => s.setPeriod('3m'))}
            {chip('p-12m', 'Last 12 months', s.period === '12m', () => s.setPeriod('12m'))}
            {chip('p-year', 'This year', s.period === 'year', () => s.setPeriod('year'))}
          </View>
          <Text style={{ color: C.textDim, fontSize: 12, fontWeight: '600', marginTop: 8, marginLeft: 3 }}>CATEGORIES</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {((basics?.categories ?? []) as Category[]).map((c) => chip(`c${c.id}`, c.name, s.catIds.has(c.id), () => toggle(s.catIds, c.id as number | 'none', s.setCatIds), c.color))}
            {chip('c-none', 'No category', s.catIds.has('none'), () => toggle(s.catIds, 'none' as number | 'none', s.setCatIds))}
          </View>
          <Text style={{ color: C.textDim, fontSize: 12, fontWeight: '600', marginTop: 8, marginLeft: 3 }}>ACCOUNTS</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {(basics?.accounts ?? []).map((a) => chip(`a${a.id}`, accountName(a), s.accIds.has(a.id), () => toggle(s.accIds, a.id, s.setAccIds)))}
          </View>
          {s.active ? (
            <Pressable onPress={s.clear} style={{ marginTop: 8, marginLeft: 3 }}>
              <Text style={{ color: C.accent, fontWeight: '700' }}>Clear search and filters</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      ) : null}
    </View>
  );
}

// What matches, across all history, grouped by day.
export function SearchResults({ s }: { s: Search }) {
  const C = useC();
  const { cats } = useStore();
  const days = useMemo(() => [...byDay((s.results ?? []).slice(0, s.limit)).entries()], [s.results, s.limit]);
  const results = s.results;
  if (s.error) return <ErrorText text={s.error} />;
  if (results === null) return null;
  const counting = results.filter((t) => countsAs(t, cats) !== 'excluded').length;
  return (
    <View style={{ flex: 1 }}>
      <Text style={{ color: C.textFaint, fontSize: 12, textAlign: 'center', marginTop: 4 }}>
        {results.length} transactions across all history{results.length !== counting ? ` · ${results.length - counting} not counted (ignored, paybacks, transfers)` : ''}
      </Text>
      {results.length === 0 ? (
        <Empty text="Nothing matches. Try other words or fewer filters." />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          {days.map(([d, list]) => (
            <View key={d} style={{ backgroundColor: C.card, marginTop: 10 }}>
              <Text style={{ color: C.textDim, fontSize: 13, fontWeight: '600', paddingHorizontal: 14, paddingTop: 8 }}>
                {dateLabel(d)} {d.slice(0, 4)}
              </Text>
              {list.map((x) => (
                <TxnRow key={x.id} t={x} cats={cats} />
              ))}
            </View>
          ))}
          {results.length > s.limit ? (
            <Pressable onPress={() => s.setLimit((n) => n + PAGE)} style={{ padding: 16, alignItems: 'center' }}>
              <Text style={{ color: C.accent, fontWeight: '700' }}>Show more ({results.length - s.limit} left)</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}
