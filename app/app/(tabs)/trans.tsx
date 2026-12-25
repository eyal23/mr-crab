import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { SearchBar, SearchResults, useTxnSearch } from '@/components/TxnSearch';
import { Empty, ErrorText, Icon, MonthHeader, Screen, Segmented, Summary, TxnRow } from '@/components/ui';
import { byDay, countsAs, totals } from '@/lib/calc';
import { addMonths, dayStr, daysIn, monthEnd, monthOf, shortMonth, todayStr, weekday, WEEKDAYS } from '@/lib/dates';
import { compact, money } from '@/lib/format';
import { useMonth, useStore, useTxns } from '@/lib/store';
import { useC } from '@/lib/theme';
import type { Category, Txn } from '@/lib/types';

type View_ = 'daily' | 'calendar' | 'monthly';

export default function Trans() {
  const { month } = useMonth();
  const { cats } = useStore();
  const [view, setView] = useState<View_>('daily');
  const { txns, counted, error } = useTxns(month, monthEnd(month));
  const t = useMemo(() => totals(counted ?? [], cats), [counted, cats]);
  const search = useTxnSearch();
  return (
    <Screen
      scroll={false}
      header={
        <>
          <MonthHeader />
          <Segmented<View_> value={view} onChange={setView} options={[['daily', 'Daily'], ['calendar', 'Calendar'], ['monthly', 'Monthly']]} />
          {search.active ? <Summary {...search.sum} /> : view !== 'monthly' ? <Summary {...t} /> : null}
          <SearchBar s={search} />
        </>
      }>
      <ErrorText text={error} />
      {search.active ? (
        <SearchResults s={search} />
      ) : view === 'monthly' ? (
        <Monthly onPick={() => setView('daily')} />
      ) : txns === null ? null : view === 'daily' ? (
        <Daily txns={txns} cats={cats} />
      ) : (
        <Calendar txns={txns} cats={cats} month={month} />
      )}
    </Screen>
  );
}

function Scroll({ children }: { children: React.ReactNode }) {
  return <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>{children}</ScrollView>;
}

function DayBlock({ date, list, cats }: { date: string; list: Txn[]; cats: Map<number, Category> }) {
  const C = useC();
  const t = totals(list, cats);
  const wd = weekday(date);
  return (
    <View style={{ backgroundColor: C.card, marginTop: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8 }}>
        <Text style={{ color: C.text, fontSize: 22, fontWeight: '700', width: 34 }}>{Number(date.slice(8, 10))}</Text>
        <View style={{ backgroundColor: wd === 6 ? C.income : wd === 5 ? C.accent : C.textFaint, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 }}>
          <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>{WEEKDAYS[wd]}</Text>
        </View>
        <Text style={{ color: C.textFaint, fontSize: 12, marginLeft: 6 }}>{date.slice(5, 7)}.{date.slice(0, 4)}</Text>
        <View style={{ flex: 1 }} />
        {t.income > 0 ? <Text style={{ color: C.income, fontSize: 13, marginRight: 14 }}>{money(t.income)}</Text> : null}
        {t.expense > 0 ? <Text style={{ color: C.expense, fontSize: 13 }}>{money(t.expense)}</Text> : null}
      </View>
      {list.map((x) => (
        <TxnRow key={x.id} t={x} cats={cats} />
      ))}
    </View>
  );
}

function Daily({ txns, cats }: { txns: Txn[]; cats: Map<number, Category> }) {
  const days = useMemo(() => [...byDay(txns).entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)), [txns]);
  if (!days.length) return <Empty text="No transactions this month." />;
  return (
    <Scroll>
      {days.map(([d, list]) => (
        <DayBlock key={d} date={d} list={list} cats={cats} />
      ))}
    </Scroll>
  );
}

function Calendar({ txns, cats, month }: { txns: Txn[]; cats: Map<number, Category>; month: string }) {
  const C = useC();
  const today = todayStr();
  const [picked, setPicked] = useState<string | null>(null);
  const days = useMemo(() => byDay(txns), [txns]);
  const lead = weekday(dayStr(month, 1)); // weeks start on Sunday
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysIn(month) }, (_, i) => dayStr(month, i + 1))];
  while (cells.length % 7) cells.push(null);
  const sel = picked && monthOf(picked) === month ? picked : null;
  return (
    <Scroll>
      <View style={{ flexDirection: 'row', backgroundColor: C.card }}>
        {WEEKDAYS.map((w, i) => (
          <Text key={w} style={{ flex: 1, textAlign: 'center', paddingVertical: 6, fontSize: 12, color: i === 6 ? C.income : i === 5 ? C.accent : C.textDim }}>
            {w}
          </Text>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, w) => (
        <View key={w} style={{ flexDirection: 'row' }}>
          {cells.slice(w * 7, w * 7 + 7).map((d, i) => {
            const t = d ? totals(days.get(d) ?? [], cats) : null;
            const on = d !== null && d === sel;
            return (
              <Pressable
                key={i}
                disabled={!d}
                onPress={() => d && setPicked(on ? null : d)}
                style={{
                  flex: 1,
                  minHeight: 62,
                  padding: 3,
                  borderRightWidth: 0.5,
                  borderBottomWidth: 0.5,
                  borderColor: C.border,
                  backgroundColor: on ? C.accentSoft : d ? C.card : C.bg,
                }}>
                {d ? (
                  <>
                    <Text style={{ fontSize: 12, fontWeight: d === today ? '800' : '500', color: d === today ? C.accent : C.text }}>{Number(d.slice(8))}</Text>
                    {t && t.income > 0 ? <Text style={{ fontSize: 10, color: C.income, textAlign: 'right' }}>{compact(t.income)}</Text> : null}
                    {t && t.expense > 0 ? <Text style={{ fontSize: 10, color: C.expense, textAlign: 'right' }}>{compact(t.expense)}</Text> : null}
                  </>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ))}
      {sel ? (
        days.get(sel)?.length ? (
          <DayBlock date={sel} list={days.get(sel)!} cats={cats} />
        ) : (
          <Empty text="Nothing on this day." />
        )
      ) : (
        <Text style={{ color: C.textDim, textAlign: 'center', marginTop: 14 }}>Tap a day to see its transactions</Text>
      )}
    </Scroll>
  );
}

function Monthly({ onPick }: { onPick: () => void }) {
  const C = useC();
  const { month, setMonth } = useMonth();
  const { cats } = useStore();
  const year = month.slice(0, 4);
  const { counted: txns } = useTxns(`${year}-01-01`, `${year}-12-31`);
  const rows = useMemo(() => {
    const m = new Map<string, Txn[]>();
    for (const t of txns ?? []) {
      const k = monthOf(t.effective_date);
      m.set(k, [...(m.get(k) ?? []), t]);
    }
    return Array.from({ length: 12 }, (_, i) => addMonths(`${year}-01-01`, i))
      .reverse()
      .map((mo) => ({ mo, t: totals(m.get(mo) ?? [], cats), n: (m.get(mo) ?? []).filter((x) => countsAs(x, cats) !== 'excluded').length }))
      .filter((r) => r.n > 0 || r.mo === month);
  }, [txns, cats, year, month]);
  const yearTotals = useMemo(() => totals(txns ?? [], cats), [txns, cats]);
  return (
    <Scroll>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10 }}>
        <Pressable onPress={() => setMonth(addMonths(month, -12))} hitSlop={12}>
          <Icon name="left" color={C.text} size={18} />
        </Pressable>
        <Text style={{ color: C.text, fontSize: 16, fontWeight: '700', marginHorizontal: 16 }}>{year}</Text>
        <Pressable onPress={() => setMonth(addMonths(month, 12))} hitSlop={12}>
          <Icon name="right" color={C.text} size={18} />
        </Pressable>
      </View>
      <Summary {...yearTotals} />
      {rows.map(({ mo, t }) => (
        <Pressable
          key={mo}
          onPress={() => {
            setMonth(mo);
            onPick();
          }}
          style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: mo === month ? C.accentSoft : C.card, paddingHorizontal: 16, paddingVertical: 14, borderTopWidth: 0.5, borderColor: C.border }}>
          <Text style={{ color: C.text, fontSize: 16, fontWeight: '600', width: 50 }}>{shortMonth(mo)}</Text>
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            <Text style={{ color: C.income, fontSize: 13 }}>{money(t.income, { whole: true })}</Text>
            <Text style={{ color: C.expense, fontSize: 13 }}>{money(t.expense, { whole: true })}</Text>
          </View>
          <Text style={{ color: t.total >= 0 ? C.text : C.expense, fontSize: 15, fontWeight: '700', width: 100, textAlign: 'right' }}>{money(t.total, { whole: true })}</Text>
        </Pressable>
      ))}
    </Scroll>
  );
}
