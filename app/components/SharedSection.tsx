import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';

import { Button, Card, Field, Label, txnTag } from '@/components/ui';
import { sharedStatus } from '@/lib/calc';
import { dateLabel, todayStr } from '@/lib/dates';
import { money } from '@/lib/format';
import { api, useStore } from '@/lib/store';
import { useC } from '@/lib/theme';
import type { PaybackLink, Txn } from '@/lib/types';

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
  const [links, setLinks] = useState<PaybackLink[]>([]);
  const [editing, setEditing] = useState<string | null>(null); // "income:expense" of the link being edited
  const [amount, setAmount] = useState('');
  useEffect(() => {
    api.paybackLinks(t.id).then(setLinks).catch(() => setLinks([]));
  }, [t.id, version]);
  useEffect(() => setShare(t.my_share !== null ? String(t.my_share) : ''), [t.my_share]);

  // Candidates: incomes from a week before to a year after the expense, or shared expenses
  // from a year before the income to a week after.
  useEffect(() => {
    const from = isExpense ? shiftDays(t.txn_date, -7) : shiftDays(t.txn_date, -365);
    const to = isExpense ? shiftDays(t.txn_date, 365) : shiftDays(t.txn_date, 7);
    api.transactions(from, to < todayStr() ? to : todayStr()).then(setNearby).catch(() => setNearby([]));
  }, [t.id, t.txn_date, isExpense, version]);

  const byId = useMemo(() => new Map(nearby.map((x) => [x.id, x])), [nearby]);
  // The other side of each link (incomes for an expense, expenses for an income), fetched if outside the window.
  const [others, setOthers] = useState<Map<number, Txn>>(new Map());
  useEffect(() => {
    const ids = links.map((l) => (isExpense ? l.income_id : l.expense_id)).filter((id) => !byId.has(id));
    if (!ids.length) return setOthers(new Map());
    api.transactionsByIds(ids).then((xs) => setOthers(new Map(xs.map((x) => [x.id, x])))).catch(() => setOthers(new Map()));
  }, [links, byId, isExpense]);
  const other = (id: number) => byId.get(id) ?? others.get(id);
  const myLinks = links.filter((l) => (isExpense ? l.expense_id === t.id : l.income_id === t.id));
  const linkedIds = new Set(myLinks.map((l) => (isExpense ? l.income_id : l.expense_id)));
  const candidates = useMemo(
    () =>
      isExpense
        ? nearby.filter((x) => x.charged_amount > 0 && !x.ignored && !linkedIds.has(x.id))
        : nearby.filter((x) => x.shared && x.id !== t.id && !linkedIds.has(x.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nearby, isExpense, t.id, links],
  );
  const incomeLeft = !isExpense ? t.charged_amount - myLinks.reduce((s, l) => s + l.applied, 0) : 0;

  // A linked row: the other transaction, how much of the payback goes to it, and its amount editor.
  const linkRow = (l: PaybackLink) => {
    const x = other(isExpense ? l.income_id : l.expense_id);
    const key = `${l.income_id}:${l.expense_id}`;
    return (
      <View key={key} style={{ paddingVertical: 9, borderTopWidth: 0.5, borderColor: C.border }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Pressable style={{ flex: 1 }} onPress={() => x && router.push(`/txn/${x.id}`)}>
            <Text style={{ color: C.text, fontSize: 14 }} numberOfLines={1}>
              {x?.description ?? 'Transaction'}
            </Text>
            <Text style={{ color: C.textFaint, fontSize: 12 }}>
              {x ? `${dateLabel(x.txn_date)} · ${money(x.charged_amount)} · ` : ''}
              {money(l.applied)} applied{l.amount === null ? ' (auto)' : ''}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setEditing(editing === key ? null : key);
              setAmount(l.amount !== null ? String(l.amount) : '');
            }}
            hitSlop={8}
            style={{ marginLeft: 10 }}>
            <Text style={{ color: C.accent, fontWeight: '700' }}>Amount</Text>
          </Pressable>
          <Pressable onPress={() => run(() => api.removePayback(l.income_id, l.expense_id))} hitSlop={8} style={{ marginLeft: 14 }}>
            <Text style={{ color: C.accent, fontWeight: '700' }}>Unlink</Text>
          </Pressable>
        </View>
        {editing === key ? (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Field label="Amount for this link (empty = automatic)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="Automatic" />
            </View>
            <Button
              kind="plain"
              title="Save"
              style={{ marginLeft: 10 }}
              onPress={() => {
                const v = Number(amount.replace(/[^0-9.]/g, ''));
                setEditing(null);
                run(() => api.addPayback(l.income_id, l.expense_id, amount.trim() && v > 0 ? v : null));
              }}
            />
          </View>
        ) : null}
      </View>
    );
  };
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
              {myLinks.length === 0 ? <Text style={{ color: C.textDim, marginTop: 6 }}>None linked yet.</Text> : null}
              {myLinks.map(linkRow)}
              <Button kind="plain" title={picking ? 'Done linking' : 'Link a payback'} style={{ marginTop: 10 }} onPress={() => setPicking(!picking)} />
              {picking ? (
                candidates.length === 0 ? (
                  <Text style={{ color: C.textDim, marginTop: 8 }}>No unlinked money in around this date.</Text>
                ) : (
                  candidates.map((x) => line(x, { label: 'Link', onPress: () => run(() => api.addPayback(x.id, t.id, null)) }))
                )
              ) : null}
            </>
          ) : null}
        </>
      ) : (
        <>
          <Label style={{ marginTop: 14 }}>Pays back shared expenses</Label>
          {myLinks.length === 0 ? <Text style={{ color: C.textDim, marginTop: 6 }}>Not linked. One payment can cover several expenses.</Text> : null}
          {myLinks.map(linkRow)}
          {myLinks.length ? (
            <Text style={{ color: incomeLeft > 0.005 ? C.warn : C.textDim, fontSize: 12, marginTop: 6 }}>
              {incomeLeft > 0.005 ? `${money(incomeLeft)} of this payment isn't applied yet` : 'All of this payment is applied'}
            </Text>
          ) : null}
          <Button kind="plain" title={picking ? 'Done linking' : 'Link shared expenses'} style={{ marginTop: 10 }} onPress={() => setPicking(!picking)} />
          {picking ? (
            candidates.length === 0 ? (
              <Text style={{ color: C.textDim, marginTop: 8 }}>No other shared expenses from the year before this payment. Mark the expense as shared first.</Text>
            ) : (
              candidates.map((x) => line(x, { label: 'Link', onPress: () => run(() => api.addPayback(t.id, x.id, null)) }))
            )
          ) : null}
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
