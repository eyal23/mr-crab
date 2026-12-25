import { Pressable, Switch, Text, View } from 'react-native';

import { Card } from '@/components/ui';
import { net } from '@/lib/calc';
import { addMonths, monthLabel, monthOf, shortMonth } from '@/lib/dates';
import { money } from '@/lib/format';
import { api, useStore } from '@/lib/store';
import { useC } from '@/lib/theme';
import type { Txn } from '@/lib/types';

// Spread a transaction over several months: it counts evenly in each month's totals, stats and
// budget, while lists keep showing the real payment on its real date.
export function SpreadSection({ t }: { t: Txn }) {
  const C = useC();
  const { run } = useStore();
  if (t.ignored || t.payback_for !== null) return null;
  const on = t.spread_months !== null && t.spread_start !== null;
  const months = t.spread_months ?? 2;
  const start = t.spread_start ?? monthOf(t.effective_date);
  const set = (n: number | null, s: string | null = start) => void run(() => api.setSpread(t.id, n, s));
  const perMonth = Math.abs(net(t)) / months;

  const stepper = (label: string, value: string, onMinus: (() => void) | null, onPlus: (() => void) | null) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}>
      <Text style={{ color: C.textDim, flex: 1 }}>{label}</Text>
      <Pressable disabled={!onMinus} onPress={onMinus ?? undefined} hitSlop={8} style={{ paddingHorizontal: 12, opacity: onMinus ? 1 : 0.3 }}>
        <Text style={{ color: C.accent, fontSize: 20, fontWeight: '700' }}>−</Text>
      </Pressable>
      <Text style={{ color: C.text, fontSize: 15, fontWeight: '600', minWidth: 110, textAlign: 'center' }}>{value}</Text>
      <Pressable disabled={!onPlus} onPress={onPlus ?? undefined} hitSlop={8} style={{ paddingHorizontal: 12, opacity: onPlus ? 1 : 0.3 }}>
        <Text style={{ color: C.accent, fontSize: 20, fontWeight: '700' }}>+</Text>
      </Pressable>
    </View>
  );

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>Spread over months</Text>
          <Text style={{ color: C.textFaint, fontSize: 12 }}>Counts evenly across several months, like a 2-month bill</Text>
        </View>
        <Switch value={on} onValueChange={(v) => set(v ? 2 : null, monthOf(t.effective_date))} trackColor={{ true: C.accent }} />
      </View>
      {on ? (
        <>
          {stepper(
            'Months',
            String(months),
            months > 2 ? () => set(months - 1) : null,
            months < 36 ? () => set(months + 1) : null,
          )}
          {stepper(
            'Starting',
            monthLabel(start),
            () => set(months, addMonths(start, -1)),
            () => set(months, addMonths(start, 1)),
          )}
          <Text style={{ color: C.textDim, marginTop: 12 }}>
            {money(perMonth)} a month, {shortMonth(start)} to {shortMonth(addMonths(start, months - 1))}
            {start.slice(0, 4) !== addMonths(start, months - 1).slice(0, 4) ? ` ${addMonths(start, months - 1).slice(0, 4)}` : ''}
            {t.shared ? ', after paybacks' : ''}
          </Text>
        </>
      ) : null}
    </Card>
  );
}
