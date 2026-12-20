import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';

import { Button, Card, Field, Label, txnTag } from '@/components/ui';
import { sharedStatus } from '@/lib/calc';
import { dateLabel, todayStr } from '@/lib/dates';
import { money } from '@/lib/format';
import { api, useStore } from '@/lib/store';
import { useC } from '@/lib/theme';
import type { Txn } from '@/lib/types';

function shiftDays(d: string, n: number): string {
  const [y, m, day] = d.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, day + n));
  return t.toISOString().slice(0, 10);
}

// Ignore, and the shared-expense controls: on an expense, share it, set your part and link paybacks;
// on an income, say which shared expense it pays back.
export function SharedSection({ t }: { t: Txn }) {
  const C = useC();
  const { run, version } = useStore();
  const isExpense = t.charged_amount < 0;
  const [share, setShare] = useState(t.my_share !== null ? String(t.my_share) : '');
  const [nearby, setNearby] = useState<Txn[]>([]);
  const [picking, setPicking] = useState(false);
  useEffect(() => setShare(t.my_share !== null ? String(t.my_share) : ''), [t.my_share]);

  // Candidates: incomes from a week before to three months after the expense, or shared expenses
  // from three months before the income to a week after.
  useEffect(() => {
    const from = isExpense ? shiftDays(t.txn_date, -7) : shiftDays(t.txn_date, -92);
    const to = isExpense ? shiftDays(t.txn_date, 92) : shiftDays(t.txn_date, 7);
    api.transactions(from, to < todayStr() ? to : todayStr()).then(setNearby).catch(() => setNearby([]));
  }, [t.id, t.txn_date, isExpense, version]);

  const paybacks = useMemo(() => nearby.filter((x) => x.payback_for === t.id), [nearby, t.id]);
  const candidates = useMemo(
    () =>
      isExpense
        ? nearby.filter((x) => x.charged_amount > 0 && x.payback_for === null && !x.ignored)
        : nearby.filter((x) => x.shared && x.id !== t.id),
    [nearby, isExpense, t.id],
  );
  const linkedExpense = !isExpense && t.payback_for !== null ? nearby.find((x) => x.id === t.payback_for) : undefined;
  const st = t.shared ? sharedStatus(t) : null;
  const tag = txnTag(t);

  const line = (x: Txn, action: { label: string; onPress: () => void }) => (
    <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderTopWidth: 0.5, borderColor: C.border }}>
      <Pressable style={{ flex: 1 }} onPress={() => router.push(`/txn/${x.id}`)}>
        <Text style={{ color: C.text, fontSize: 14 }} numberOfLines={1}>
          {x.description}
        </Text>
        <Text style={{ color: C.textFaint, fontSize: 12 }}>
          {dateLabel(x.txn_date)} · {money(x.charged_amount)}
          {x.shared ? ` · ${txnTag(x)?.text ?? ''}` : ''}
        </Text>
      </Pressable>
      <Pressable onPress={action.onPress} hitSlop={8} style={{ marginLeft: 10 }}>
        <Text style={{ color: C.accent, fontWeight: '700' }}>{action.label}</Text>
      </Pressable>
    </View>
  );

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>Ignore</Text>
          <Text style={{ color: C.textFaint, fontSize: 12 }}>Stays in the list, counts nowhere</Text>
        </View>
        <Switch value={t.ignored} onValueChange={(v) => void run(() => api.setIgnored(t.id, v))} trackColor={{ true: C.accent }} />
      </View>

      {isExpense ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 14 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>Shared expense</Text>
              <Text style={{ color: C.textFaint, fontSize: 12 }}>Paybacks from others lower its cost</Text>
            </View>
            <Switch value={t.shared} onValueChange={(v) => void run(() => api.setShared(t.id, v))} trackColor={{ true: C.accent }} />
          </View>
          {t.shared && st ? (
            <>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 12 }}>
                <Stat label="Paid" value={money(-t.charged_amount)} />
                <Stat label="Back so far" value={money(st.back)} />
                <Stat label="Your cost now" value={money(-t.charged_amount - st.back)} />
                {st.open !== null ? <Stat label={st.resolved ? 'Resolved' : 'Still owed'} value={money(st.open)} /> : null}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
                <View style={{ flex: 1 }}>
                  <Field label="Your own share" value={share} onChangeText={setShare} keyboardType="decimal-pad" placeholder="Not set" />
                </View>
                <Button
                  kind="plain"
                  title="Save"
                  style={{ marginLeft: 10 }}
                  onPress={() => run(() => api.setMyShare(t.id, share.trim() ? Number(share.replace(/[^0-9.]/g, '')) || 0 : null))}
                />
              </View>
              <Label style={{ marginTop: 14 }}>Paybacks</Label>
              {paybacks.length === 0 ? <Text style={{ color: C.textDim, marginTop: 6 }}>None linked yet.</Text> : null}
              {paybacks.map((x) => line(x, { label: 'Unlink', onPress: () => run(() => api.linkPayback(x.id, null)) }))}
              <Button kind="plain" title={picking ? 'Done linking' : 'Link a payback'} style={{ marginTop: 10 }} onPress={() => setPicking(!picking)} />
              {picking ? (
                candidates.length === 0 ? (
                  <Text style={{ color: C.textDim, marginTop: 8 }}>No unlinked money in around this date.</Text>
                ) : (
                  candidates.map((x) => line(x, { label: 'Link', onPress: () => run(() => api.linkPayback(x.id, t.id)) }))
                )
              ) : null}
            </>
          ) : null}
        </>
      ) : (
        <>
          <Label style={{ marginTop: 14 }}>Payback for a shared expense</Label>
          {t.payback_for !== null ? (
            linkedExpense ? (
              line(linkedExpense, { label: 'Unlink', onPress: () => run(() => api.linkPayback(t.id, null)) })
            ) : (
              <Button kind="plain" title="Unlink" style={{ marginTop: 8 }} onPress={() => run(() => api.linkPayback(t.id, null))} />
            )
          ) : candidates.length === 0 ? (
            <Text style={{ color: C.textDim, marginTop: 6 }}>No shared expenses around this date. Mark the expense as shared first.</Text>
          ) : (
            candidates.map((x) => line(x, { label: 'Link', onPress: () => run(() => api.linkPayback(t.id, x.id)) }))
          )}
        </>
      )}
      {tag ? <Text style={{ color: C.textDim, fontSize: 12, marginTop: 10 }}>{tag.text}</Text> : null}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const C = useC();
  return (
    <View style={{ width: '50%', paddingVertical: 4 }}>
      <Text style={{ color: C.textDim, fontSize: 12 }}>{label}</Text>
      <Text style={{ color: C.text, fontSize: 16, fontWeight: '700' }}>{value}</Text>
    </View>
  );
}
