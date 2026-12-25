import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { Button, Card, Label } from '@/components/ui';
import { net } from '@/lib/calc';
import { addMonths, dateLabel, monthLabel } from '@/lib/dates';
import { accountName, money } from '@/lib/format';
import { useC } from '@/lib/theme';
import type { MarkSuggestion, Txn } from '@/lib/types';

const TITLE: Record<MarkSuggestion['kind'], string> = {
  ignore: 'Claude suggests ignoring this',
  shared: 'Claude suggests this is a shared expense',
  payback: 'Claude suggests this pays back a shared expense',
  spread: 'Claude suggests spreading this over months',
};

function TxnLine({ t, big }: { t: Txn; big?: boolean }) {
  const C = useC();
  return (
    <Pressable onPress={() => router.push(`/txn/${t.id}`)} style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.text, fontSize: big ? 17 : 15, fontWeight: big ? '600' : '500' }}>{t.description}</Text>
        <Text style={{ color: C.textDim, fontSize: 13, marginTop: 2 }}>
          {dateLabel(t.txn_date)} · {accountName({ company: t.company, label: t.account_label, account_last4: t.account_last4 })}
        </Text>
      </View>
      <Text style={{ color: t.charged_amount >= 0 ? C.income : C.expense, fontSize: big ? 18 : 15, fontWeight: '700', marginLeft: 8 }}>
        {money(t.charged_amount)}
      </Text>
    </Pressable>
  );
}

// One suggestion: what Claude proposes and why, with Confirm (applies it) and Dismiss (won't be suggested again).
export function SuggestionCard({ s, txns, onConfirm, onDismiss }: {
  s: MarkSuggestion;
  txns: Map<number, Txn>;
  onConfirm: () => void;
  onDismiss: () => void;
}) {
  const C = useC();
  const t = txns.get(s.transaction_id);
  const ids = s.expense_ids ?? (s.expense_id !== null ? [s.expense_id] : []);
  const expenses = ids.map((id, i) => ({ e: txns.get(id), amount: s.amounts?.[i] ?? null })).filter((x) => x.e);
  if (!t) return null;
  return (
    <Card style={{ borderWidth: 1.5, borderColor: C.accentSoft }}>
      <Label style={{ color: C.accent }}>{TITLE[s.kind]}</Label>
      <View style={{ marginTop: 8 }}>
        <TxnLine t={t} big />
      </View>
      {s.kind === 'payback' && expenses.length ? (
        <View style={{ marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: C.chip }}>
          <Text style={{ color: C.textDim, fontSize: 12, marginBottom: 4 }}>
            {expenses.length === 1 ? 'For this expense' : `For these ${expenses.length} expenses`}
            {expenses.some((x) => !x.e!.shared) ? ' (marked shared when you confirm)' : ''}
          </Text>
          {expenses.map(({ e, amount }) => (
            <View key={e!.id} style={{ marginTop: 6 }}>
              <TxnLine t={e!} />
              {amount !== null ? <Text style={{ color: C.textDim, fontSize: 12 }}>{money(amount)} of this payment</Text> : null}
            </View>
          ))}
        </View>
      ) : null}
      {s.kind === 'spread' && s.spread_months && s.spread_start ? (
        <View style={{ marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: C.chip }}>
          <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>
            {money(Math.abs(net(t)) / s.spread_months)} a month for {s.spread_months} months
          </Text>
          <Text style={{ color: C.textDim, fontSize: 13, marginTop: 2 }}>
            {monthLabel(s.spread_start)} to {monthLabel(addMonths(s.spread_start, s.spread_months - 1))}
          </Text>
        </View>
      ) : null}
      {s.kind === 'shared' && s.my_share !== null ? (
        <Text style={{ color: C.text, marginTop: 8 }}>Your share: {money(s.my_share)}</Text>
      ) : null}
      {s.reason ? <Text style={{ color: C.textDim, fontSize: 13, marginTop: 8 }}>{s.reason}</Text> : null}
      <View style={{ flexDirection: 'row', marginTop: 12 }}>
        <Button title="Confirm" style={{ flex: 1 }} onPress={onConfirm} />
        <Button kind="plain" title="Dismiss" style={{ marginLeft: 10, paddingHorizontal: 20 }} onPress={onDismiss} />
      </View>
    </Card>
  );
}
