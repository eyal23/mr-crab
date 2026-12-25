import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Text } from 'react-native';

import { Card, Empty, Screen, TitleBar, TxnRow } from '@/components/ui';
import { countsAs } from '@/lib/calc';
import { monthEnd, monthLabel } from '@/lib/dates';
import { money } from '@/lib/format';
import { useStore, useTxns } from '@/lib/store';
import { useC } from '@/lib/theme';

// One category's transactions in a month (from Stats or Budget). id "none" = no category.
export default function CategoryMonth() {
  const C = useC();
  const { id, month, side } = useLocalSearchParams<{ id: string; month: string; side: 'expense' | 'income' }>();
  const { cats } = useStore();
  const { counted: txns } = useTxns(month, monthEnd(month));
  const catId = id === 'none' ? null : Number(id);
  const list = useMemo(
    () =>
      (txns ?? []).filter(
        (t) => t.category_id === catId && (catId !== null || countsAs(t, cats) === side),
      ),
    [txns, catId, cats, side],
  );
  const net = list.reduce((s, t) => s + t.charged_amount, 0);
  const name = catId === null ? 'No category' : cats.get(catId)?.name ?? 'Category';
  return (
    <Screen header={<TitleBar title={`${name} · ${monthLabel(month)}`} back />}>
      {txns === null ? null : list.length === 0 ? (
        <Empty text="Nothing here this month." />
      ) : (
        <>
          <Text style={{ color: C.textDim, textAlign: 'center', marginTop: 14 }}>
            {list.length} transactions · {money(Math.abs(net))} {net < 0 ? 'spent' : 'in'}
          </Text>
          <Card style={{ padding: 0, overflow: 'hidden' }}>
            {list.map((t) => (
              <TxnRow key={t.id} t={t} cats={cats} />
            ))}
          </Card>
        </>
      )}
    </Screen>
  );
}
