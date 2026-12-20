import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Switch, Text, TextInput, View } from 'react-native';

import { Button, Card, Dot, Field, Label, Screen, TitleBar } from '@/components/ui';
import { activeFixedCosts, planFor } from '@/lib/calc';
import { monthLabel, thisMonth } from '@/lib/dates';
import { money } from '@/lib/format';
import { api, useStore } from '@/lib/store';
import { useC } from '@/lib/theme';

const toNum = (s: string) => {
  const n = Number(s.replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

// Edit the plan for a month. Saving stores it for that month; later months keep using it until changed.
export default function PlanEdit() {
  const C = useC();
  const params = useLocalSearchParams<{ month?: string }>();
  const month = params.month ?? thisMonth();
  const { basics, run } = useStore();
  const [income, setIncome] = useState('');
  const [savings, setSavings] = useState('');
  const [draft, setDraft] = useState(true);
  const [amounts, setAmounts] = useState<Record<number, string>>({});

  useEffect(() => {
    if (!basics) return;
    const { plan, budgets } = planFor(month, basics);
    setIncome(plan ? String(plan.net_income) : '');
    setSavings(plan?.savings != null ? String(plan.savings) : '');
    setDraft(plan?.draft ?? true);
    setAmounts(Object.fromEntries(budgets.map((b) => [b.category_id, String(b.amount)])));
  }, [basics, month]);

  const expenseCats = (basics?.categories ?? []).filter((c) => c.kind === 'expense');
  const fixed = basics ? activeFixedCosts(month, basics.fixedCosts) : [];
  const fixedTotal = fixed.reduce((s, f) => s + f.amount, 0);
  const catTotal = Object.values(amounts).reduce((s, v) => s + toNum(v), 0);
  const left = toNum(income) - fixedTotal - catTotal - (savings.trim() ? toNum(savings) : 0);
  const fixedBy = useMemo(() => {
    const m = new Map<number, number>();
    for (const f of fixed) if (f.category_id !== null) m.set(f.category_id, (m.get(f.category_id) ?? 0) + f.amount);
    return m;
  }, [fixed]);

  async function save() {
    const ok = await run(() =>
      api.savePlan(
        month,
        toNum(income),
        savings.trim() ? toNum(savings) : null,
        draft,
        Object.fromEntries(Object.entries(amounts).map(([k, v]) => [Number(k), toNum(v)])),
      ),
    );
    if (ok) router.back();
  }

  return (
    <Screen header={<TitleBar title={`Budget from ${monthLabel(month)}`} back />}>
      <Card>
        <Field label="Net income per month" value={income} onChangeText={setIncome} keyboardType="decimal-pad" placeholder="0" />
        <Field label="Savings per month (leave empty if not decided)" value={savings} onChangeText={setSavings} keyboardType="decimal-pad" placeholder="Not set" />
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 14 }}>
          <Text style={{ color: C.text, fontSize: 15, flex: 1 }}>Category amounts are draft estimates</Text>
          <Switch value={draft} onValueChange={setDraft} trackColor={{ true: C.accent }} />
        </View>
      </Card>
      <Card>
        <Label>Per category, per month</Label>
        {expenseCats.map((c) => (
          <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
            <Dot color={c.color ?? C.textFaint} />
            <View style={{ flex: 1, marginLeft: 8 }}>
              <Text style={{ color: C.text, fontSize: 15 }}>{c.name}</Text>
              {fixedBy.get(c.id) ? <Text style={{ color: C.textFaint, fontSize: 12 }}>+ {money(fixedBy.get(c.id)!)} fixed costs</Text> : null}
            </View>
            <TextInput
              value={amounts[c.id] ?? ''}
              onChangeText={(v) => setAmounts((a) => ({ ...a, [c.id]: v }))}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={C.textFaint}
              style={{ color: C.text, backgroundColor: C.chip, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, width: 110, textAlign: 'right', fontSize: 16 }}
            />
          </View>
        ))}
      </Card>
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ color: C.textDim }}>Fixed costs</Text>
          <Pressable onPress={() => router.push('/fixed-costs')}>
            <Text style={{ color: C.accent }}>{money(fixedTotal)} · edit</Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
          <Text style={{ color: C.textDim }}>Categories</Text>
          <Text style={{ color: C.text }}>{money(catTotal)}</Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
          <Text style={{ color: C.text, fontWeight: '700' }}>Unassigned</Text>
          <Text style={{ color: left < 0 ? C.expense : C.ok, fontWeight: '800' }}>{money(left)}</Text>
        </View>
      </Card>
      <Button title="Save" onPress={save} disabled={!income} style={{ margin: 12 }} />
    </Screen>
  );
}
