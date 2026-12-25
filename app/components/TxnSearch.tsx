import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { Dot, Empty, ErrorText, Summary, TxnRow } from '@/components/ui';
import { byDay, countsAs, totals } from '@/lib/calc';
import { addMonths, dateLabel, thisMonth, todayStr } from '@/lib/dates';
import { accountName } from '@/lib/format';
import { api, useStore } from '@/lib/store';
import { useC } from '@/lib/theme';
import type { Category, Txn } from '@/lib/types';

type Side = 'all' | 'expense' | 'income';
type Period = 'all' | '3m' | '12m' | 'year';
const PAGE = 150;

// Search and filter every transaction, across all history: text, money in or out, period,
// categories and accounts. Shows real payments; ignored ones are kept and marked.
export function TxnSearch() {
  const C = useC();
  const { basics, cats, version } = useStore();
  const [all, setAll] = useState<Txn[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [side, setSide] = useState<Side>('all');
  const [period, setPeriod] = useState<Period>('all');
  const [catIds, setCatIds] = useState<Set<number | 'none'>>(new Set());
  const [accIds, setAccIds] = useState<Set<number>>(new Set());
  const [showFilters, setShowFilters] = useState(false);
  const [limit, setLimit] = useState(PAGE);

  useEffect(() => {
    let live = true;
    api
      .transactions('2000-01-01', todayStr())
      .then((t) => live && (setAll(t.filter((x) => x.effective_date <= todayStr())), setError(null)))
      .catch((e) => live && setError(String(e?.message ?? e)));
    return () => {
      live = false;
    };
  }, [version]);
  useEffect(() => setLimit(PAGE), [q, side, period, catIds, accIds]);

  const results = useMemo(() => {
    if (!all) return null;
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
  }, [all, q, side, period, catIds, accIds, cats]);

  const sum = useMemo(() => totals(results ?? [], cats), [results, cats]);
  const days = useMemo(() => [...byDay((results ?? []).slice(0, limit)).entries()], [results, limit]);
  const counting = (results ?? []).filter((t) => countsAs(t, cats) !== 'excluded').length;

  const toggle = <T,>(set: Set<T>, v: T, put: (s: Set<T>) => void) => {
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
  const nFilters = (side !== 'all' ? 1 : 0) + (period !== 'all' ? 1 : 0) + catIds.size + accIds.size;
  const expenseCats = (basics?.categories ?? []) as Category[];

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 12, paddingTop: 10, backgroundColor: C.bg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search all transactions"
            placeholderTextColor={C.textFaint}
            autoCorrect={false}
            style={{ flex: 1, backgroundColor: C.card, color: C.text, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, borderWidth: 0.5, borderColor: C.border }}
          />
          <Pressable onPress={() => setShowFilters((v) => !v)} hitSlop={8} style={{ marginLeft: 10 }}>
            <Text style={{ color: C.accent, fontWeight: '700' }}>{showFilters ? 'Hide filters' : nFilters ? `Filters (${nFilters})` : 'Filters'}</Text>
          </Pressable>
        </View>
        {showFilters ? (
          <ScrollView style={{ maxHeight: 300 }} contentContainerStyle={{ paddingVertical: 6 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {chip('s-all', 'All', side === 'all', () => setSide('all'))}
              {chip('s-exp', 'Expenses', side === 'expense', () => setSide('expense'))}
              {chip('s-inc', 'Income', side === 'income', () => setSide('income'))}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 }}>
              {chip('p-all', 'Any time', period === 'all', () => setPeriod('all'))}
              {chip('p-3m', 'Last 3 months', period === '3m', () => setPeriod('3m'))}
              {chip('p-12m', 'Last 12 months', period === '12m', () => setPeriod('12m'))}
              {chip('p-year', 'This year', period === 'year', () => setPeriod('year'))}
            </View>
            <Text style={{ color: C.textDim, fontSize: 12, fontWeight: '600', marginTop: 8, marginLeft: 3 }}>CATEGORIES</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {expenseCats.map((c) => chip(`c${c.id}`, c.name, catIds.has(c.id), () => toggle(catIds, c.id as number | 'none', setCatIds), c.color))}
              {chip('c-none', 'No category', catIds.has('none'), () => toggle(catIds, 'none' as number | 'none', setCatIds))}
            </View>
            <Text style={{ color: C.textDim, fontSize: 12, fontWeight: '600', marginTop: 8, marginLeft: 3 }}>ACCOUNTS</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {(basics?.accounts ?? []).map((a) => chip(`a${a.id}`, accountName(a), accIds.has(a.id), () => toggle(accIds, a.id, setAccIds)))}
            </View>
            {nFilters ? (
              <Pressable
                onPress={() => (setSide('all'), setPeriod('all'), setCatIds(new Set()), setAccIds(new Set()))}
                style={{ marginTop: 8, marginLeft: 3 }}>
                <Text style={{ color: C.accent, fontWeight: '700' }}>Clear filters</Text>
              </Pressable>
            ) : null}
          </ScrollView>
        ) : null}
      </View>
      <ErrorText text={error} />
      {results === null ? null : (
        <>
          <Summary {...sum} />
          <Text style={{ color: C.textFaint, fontSize: 12, textAlign: 'center', marginTop: 6 }}>
            {results.length} transactions{results.length !== counting ? ` · ${results.length - counting} not counted (ignored, paybacks, transfers)` : ''}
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
              {results.length > limit ? (
                <Pressable onPress={() => setLimit((n) => n + PAGE)} style={{ padding: 16, alignItems: 'center' }}>
                  <Text style={{ color: C.accent, fontWeight: '700' }}>Show more ({results.length - limit} left)</Text>
                </Pressable>
              ) : null}
            </ScrollView>
          )}
        </>
      )}
    </View>
  );
}
