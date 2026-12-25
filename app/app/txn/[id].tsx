import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { SharedSection } from '@/components/SharedSection';
import { SpreadSection } from '@/components/SpreadSection';
import { Button, Card, CategoryChip, Field, Label, Screen, TitleBar } from '@/components/ui';
import { dateLabel } from '@/lib/dates';
import { accountName, foreign, money } from '@/lib/format';
import { api, useStore } from '@/lib/store';
import { useC } from '@/lib/theme';
import type { Txn } from '@/lib/types';

export default function TxnDetail() {
  const C = useC();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { basics, cats, run, version } = useStore();
  const [t, setT] = useState<Txn | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => {
    api.transaction(Number(id)).then((x) => {
      setT(x);
      setNote(x?.note ?? '');
    });
  }, [id, version]);
  if (!t) return <Screen header={<TitleBar title="Transaction" back />}>{null}</Screen>;

  const c = t.category_id !== null ? cats.get(t.category_id) : undefined;
  const line = (label: string, value: string | null) =>
    value ? (
      <View style={{ flexDirection: 'row', paddingVertical: 7 }}>
        <Text style={{ color: C.textDim, width: 110, fontSize: 14 }}>{label}</Text>
        <Text style={{ color: C.text, flex: 1, fontSize: 14 }}>{value}</Text>
      </View>
    ) : null;

  return (
    <Screen header={<TitleBar title="Transaction" back />}>
      <Card>
        <Text style={{ color: C.text, fontSize: 19, fontWeight: '700' }}>{t.description}</Text>
        <Text style={{ color: t.charged_amount >= 0 ? C.income : C.expense, fontSize: 26, fontWeight: '800', marginTop: 6 }}>{money(t.charged_amount)}</Text>
        <View style={{ marginTop: 8 }}>
          {line('Date', dateLabel(t.txn_date))}
          {line('Charged on', t.processed_date && t.processed_date !== t.txn_date ? dateLabel(t.processed_date) : null)}
          {line('Account', accountName({ company: t.company, label: t.account_label, account_last4: t.account_last4 }))}
          {line('Payment', t.installment_total && t.installment_total > 1 ? `${t.installment_no} of ${t.installment_total}` : null)}
          {line('Original', t.original_currency && t.original_currency !== 'ILS' && t.original_amount !== null ? foreign(t.original_amount, t.original_currency) : null)}
          {line('Status', t.status === 'pending' ? 'Pending' : null)}
          {line('Bank note', t.memo)}
        </View>
      </Card>
      <Card>
        <Label>
          Category{' '}
          {c ? (t.verified ? '· checked by you' : t.category_source === 'rule' ? '· matched by a rule, not checked' : "· Claude's guess, not checked") : '· none yet'}
        </Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8, marginHorizontal: -4 }}>
          {(basics?.categories ?? []).map((x) => (
            <CategoryChip key={x.id} c={x} selected={x.id === t.category_id} onPress={() => run(() => api.setCategory(t.id, x.id, note || null))} />
          ))}
        </View>
        {c && !t.verified ? (
          <Button
            title={`Confirm ${c.name}`}
            style={{ marginTop: 12 }}
            onPress={() => run(() => (t.category_source === 'rule' ? api.setCategory(t.id, c.id) : api.confirmCategory(t.id)))}
          />
        ) : null}
        <Field label="Note" value={note} onChangeText={setNote} placeholder="Optional" />
        {c && note !== (t.note ?? '') ? (
          <Button kind="plain" title="Save note" style={{ marginTop: 10 }} onPress={() => run(() => api.setCategory(t.id, c.id, note || null))} />
        ) : null}
      </Card>
      <SharedSection t={t} />
      <SpreadSection t={t} />
      <Button kind="plain" title="Done" style={{ margin: 12 }} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
    </Screen>
  );
}
