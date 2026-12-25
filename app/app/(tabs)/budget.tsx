import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';

import { BudgetBar, Card, Dot, Empty, ErrorText, Icon, Label, MonthHeader, Screen } from '@/components/ui';
import { activeFixedCosts, budgetView } from '@/lib/calc';
import { daysIn, monthEnd, monthLabel, thisMonth, todayStr } from '@/lib/dates';
import { money } from '@/lib/format';
import { useMonth, useStore, useTxns } from '@/lib/store';
import { useC } from '@/lib/theme';

export default function Budget() {
  const C = useC();
  const { month } = useMonth();
  const { basics, error } = useStore();
  const { counted: txns } = useTxns(month, monthEnd(month));
  const v = useMemo(() => (basics ? budgetView(month, basics, txns ?? []) : null), [basics, month, txns]);
  const fixed = useMemo(() => (basics ? activeFixedCosts(month, basics.fixedCosts) : []), [basics, month]);
  const monthShare = month === thisMonth() ? Number(todayStr().slice(8, 10)) / daysIn(month) : null;

  const edit = (
    <Pressable onPress={() => router.push({ pathname: '/plan', params: { month } })} hitSlop={12} accessibilityLabel="Edit budget">
      <Icon name="edit" color={C.accent} />
    </Pressable>
  );

  if (!v) return <Screen header={<MonthHeader right={edit} />}><ErrorText text={error} /></Screen>;
  const row = (label: string, value: string, color = C.text, bold = false) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
      <Text style={{ color: bold ? C.text : C.textDim, fontSize: 15, fontWeight: bold ? '700' : '400' }}>{label}</Text>
      <Text style={{ color, fontSize: 15, fontWeight: bold ? '800' : '600' }}>{value}</Text>
    </View>
  );
  const spentTotal = v.lines.reduce((s, l) => s + Math.max(l.spent, 0), 0) + v.unbudgetedSpent;
  const plannedTotal = v.fixedTotal + v.categoryTotal;

  return (
    <Screen header={<MonthHeader right={edit} />}>
      <ErrorText text={error} />
      {!v.plan ? (
        <Empty text="No budget for this month yet. Tap the pencil to set one." />
      ) : (
        <>
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Label>Plan{v.plan.month !== month ? ` from ${monthLabel(v.plan.month)}` : ''}</Label>
              {v.plan.draft ? (
                <View style={{ backgroundColor: C.accentSoft, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, marginLeft: 8 }}>
                  <Text style={{ color: C.accent, fontSize: 11, fontWeight: '700' }}>DRAFT ESTIMATES</Text>
                </View>
              ) : null}
            </View>
            {row('Net income', money(v.income), C.income)}
            {row('Fixed costs', `−${money(v.fixedTotal)}`)}
            {row('Category budgets', `−${money(v.categoryTotal)}`)}
            {row('Savings', v.savings === null ? 'not set yet' : `−${money(v.savings)}`, v.savings === null ? C.textFaint : C.text)}
            <View style={{ height: 0.5, backgroundColor: C.border, marginTop: 10 }} />
            {row('Unassigned', money(v.unassigned), v.unassigned < 0 ? C.expense : C.ok, true)}
          </Card>

          <Card>
            <Label>This month so far</Label>
            {row('Spent', money(spentTotal, { whole: true }), C.expense, true)}
            {row('Planned spending', money(plannedTotal, { whole: true }))}
            <BudgetBar spent={spentTotal} budget={plannedTotal} monthShare={monthShare} color={C.accent} />
            {v.unbudgetedSpent > 0 ? (
              <Text style={{ color: C.textDim, fontSize: 13, marginTop: 8 }}>{money(v.unbudgetedSpent, { whole: true })} has no category yet (on the Review tab).</Text>
            ) : null}
          </Card>

          <Card style={{ paddingHorizontal: 0, paddingBottom: 4 }}>
            <Label style={{ marginHorizontal: 14 }}>By category</Label>
            {v.lines
              .slice()
              .sort((a, b) => b.budget + b.fixed - (a.budget + a.fixed))
              .map((l) => {
                const planned = l.budget + l.fixed;
                const left = planned - l.spent;
                return (
                  <Pressable
                    key={l.category.id}
                    onPress={() => router.push({ pathname: '/category/[id]', params: { id: String(l.category.id), month, side: 'expense' } })}
                    style={{ paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: 0.5, borderColor: C.border, marginTop: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Dot color={l.category.color ?? C.textFaint} />
                      <Text style={{ color: C.text, fontSize: 15, marginLeft: 8, flex: 1 }}>
                        {l.category.name}
                        {l.fixed > 0 ? <Text style={{ color: C.textFaint, fontSize: 12 }}>  fixed costs</Text> : null}
                      </Text>
                      <Text style={{ color: C.text, fontSize: 14, fontWeight: '600' }}>
                        {money(l.spent, { whole: true })}
                        <Text style={{ color: C.textDim, fontWeight: '400' }}> / {planned > 0 ? money(planned, { whole: true }) : 'no budget'}</Text>
                      </Text>
                    </View>
                    <BudgetBar spent={l.spent} budget={planned} monthShare={monthShare} color={l.category.color ?? C.accent} />
                    {planned > 0 ? (
                      <Text style={{ color: left < 0 ? C.expense : C.textDim, fontSize: 12, marginTop: 5 }}>
                        {left < 0 ? `${money(-left, { whole: true })} over` : `${money(left, { whole: true })} left`}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
          </Card>

          <Card style={{ paddingHorizontal: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14 }}>
              <Label style={{ flex: 1 }}>Fixed costs</Label>
              <Pressable onPress={() => router.push('/fixed-costs')} hitSlop={10}>
                <Text style={{ color: C.accent, fontWeight: '600' }}>Edit</Text>
              </Pressable>
            </View>
            {fixed.map((f) => (
              <View key={f.id} style={{ flexDirection: 'row', paddingHorizontal: 14, paddingVertical: 9, borderTopWidth: 0.5, borderColor: C.border, marginTop: 6 }}>
                <Text style={{ color: C.text, flex: 1, fontSize: 15 }}>{f.name}</Text>
                <Text style={{ color: C.text, fontSize: 15 }}>{money(f.amount)}</Text>
              </View>
            ))}
          </Card>
        </>
      )}
    </Screen>
  );
}
