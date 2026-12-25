import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Card, Donut, Dot, Empty, ErrorText, Icon, MonthHeader, Screen, Segmented } from '@/components/ui';
import { slices, totals } from '@/lib/calc';
import { monthEnd } from '@/lib/dates';
import { money, pct } from '@/lib/format';
import { useMonth, useStore, useTxns } from '@/lib/store';
import { useC } from '@/lib/theme';

type Side = 'expense' | 'income';

export default function Stats() {
  const C = useC();
  const { month } = useMonth();
  const { cats } = useStore();
  const [side, setSide] = useState<Side>('expense');
  const { counted: txns, error } = useTxns(month, monthEnd(month));
  const parts = useMemo(() => slices(txns ?? [], cats, side), [txns, cats, side]);
  const t = useMemo(() => totals(txns ?? [], cats), [txns, cats]);
  const sum = parts.reduce((a, p) => a + p.amount, 0);
  return (
    <Screen
      header={
        <>
          <MonthHeader />
          <Segmented<Side>
            value={side}
            onChange={setSide}
            options={[
              ['expense', `Expenses ${money(t.expense, { whole: true })}`],
              ['income', `Income ${money(t.income, { whole: true })}`],
            ]}
          />
        </>
      }>
      <ErrorText text={error} />
      {txns === null ? null : parts.length === 0 ? (
        <Empty text={side === 'expense' ? 'No spending this month.' : 'No income this month.'} />
      ) : (
        <>
          <View style={{ alignItems: 'center', marginTop: 16 }}>
            <View>
              <Donut parts={parts.map((p) => ({ color: p.color, value: p.amount }))} />
              <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' } as any}>
                <Text style={{ color: C.textDim, fontSize: 12 }}>{side === 'expense' ? 'Spent' : 'Received'}</Text>
                <Text style={{ color: C.text, fontSize: 20, fontWeight: '800' }}>{money(sum, { whole: true })}</Text>
              </View>
            </View>
          </View>
          <Card style={{ padding: 0 }}>
            {parts.map((p, i) => (
              <Pressable
                key={p.id ?? 'none'}
                onPress={() => router.push({ pathname: '/category/[id]', params: { id: String(p.id ?? 'none'), month, side } })}
                style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 13, borderTopWidth: i ? 0.5 : 0, borderColor: C.border }}>
                <View style={{ backgroundColor: p.color, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3, minWidth: 44, alignItems: 'center' }}>
                  <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }}>{pct(p.amount / sum)}</Text>
                </View>
                <Text style={{ color: C.text, fontSize: 15, marginLeft: 10, flex: 1 }}>{p.name}</Text>
                <Text style={{ color: C.text, fontSize: 15, fontWeight: '600', marginRight: 6 }}>{money(p.amount, { whole: true })}</Text>
                <Icon name="right" color={C.textFaint} size={16} />
              </Pressable>
            ))}
          </Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 12 }}>
            <Dot color={C.textFaint} size={6} />
            <Text style={{ color: C.textFaint, fontSize: 12, marginLeft: 6 }}>Card bills, own transfers and savings are left out</Text>
          </View>
        </>
      )}
    </Screen>
  );
}
