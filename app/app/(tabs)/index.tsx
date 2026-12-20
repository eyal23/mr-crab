import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable } from 'react-native';
import { Text, View } from 'react-native';

import { SuggestionCard } from '@/components/SuggestionCard';
import { Button, Card, CategoryChip, Dot, Empty, ErrorText, Label, Screen, TitleBar } from '@/components/ui';
import { dateLabel } from '@/lib/dates';
import { accountName, foreign, money } from '@/lib/format';
import { api, useReviewQueue, useStore, useSuggestions } from '@/lib/store';
import { useC } from '@/lib/theme';
import type { Txn } from '@/lib/types';

// The main flow: Claude proposes a category for every transaction; confirm it with one tap or pick another.
export default function Review() {
  const C = useC();
  const { basics, cats, run, error } = useStore();
  const queue = useReviewQueue();
  const sugg = useSuggestions();
  const [doneSugg, setDoneSugg] = useState<Set<number>>(new Set());
  useEffect(() => setDoneSugg(new Set()), [sugg]);
  const suggItems = useMemo(() => (sugg?.items ?? []).filter((x) => !doneSugg.has(x.id)), [sugg, doneSugg]);
  function decide(id: number, fn: () => Promise<void>) {
    setDoneSugg((d) => new Set(d).add(id));
    run(fn);
  }
  const [done, setDone] = useState<Set<number>>(new Set());
  const [changing, setChanging] = useState<number | null>(null);
  useEffect(() => setDone(new Set()), [queue]);

  const items = useMemo(() => (queue ?? []).filter((t) => !done.has(t.id)), [queue, done]);
  const choices = useMemo(() => (basics?.categories ?? []).slice().sort((a, b) => kindOrder(a.kind) - kindOrder(b.kind) || a.sort - b.sort), [basics]);

  function act(t: Txn, fn: () => Promise<void>) {
    setDone((d) => new Set(d).add(t.id)); // drop it from the list right away
    setChanging(null);
    run(fn);
  }

  const noAccess = basics !== null && basics.categories.length === 0;
  return (
    <Screen header={<TitleBar title="Review" right={<Text style={{ color: C.textDim }}>{items.length + suggItems.length ? `${items.length + suggItems.length} to check` : ''}</Text>} />}>
      <ErrorText text={error} />
      {noAccess ? (
        <Empty text="This account can't see the finance data yet. Open More to see its account id, and ask Claude to give it access." />
      ) : queue === null ? null : items.length === 0 && suggItems.length === 0 ? (
        <Empty text="All caught up. Every transaction has a category you've checked." />
      ) : (
        <>
        {suggItems.slice(0, 20).map((x) => (
          <SuggestionCard
            key={`s${x.id}`}
            s={x}
            txns={sugg!.txns}
            onConfirm={() => decide(x.id, () => api.acceptSuggestion(x.id))}
            onDismiss={() => decide(x.id, () => api.dismissSuggestion(x.id))}
          />
        ))}
        {suggItems.length > 20 ? <Text style={{ color: C.textDim, textAlign: 'center', marginTop: 10 }}>{suggItems.length - 20} more suggestions after these</Text> : null}
        {items.slice(0, 30).map((t) => {
          const proposed = t.category_id !== null ? cats.get(t.category_id) : undefined;
          const open = changing === t.id || !proposed;
          return (
            <Card key={t.id}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text, fontSize: 17, fontWeight: '600' }}>{t.description}</Text>
                  <Text style={{ color: C.textDim, fontSize: 13, marginTop: 3 }}>
                    {dateLabel(t.txn_date)} · {accountName({ company: t.company, label: t.account_label, account_last4: t.account_last4 })}
                    {t.installment_total && t.installment_total > 1 ? ` · payment ${t.installment_no} of ${t.installment_total}` : ''}
                    {t.status === 'pending' ? ' · pending' : ''}
                  </Text>
                  {t.memo ? <Text style={{ color: C.textDim, fontSize: 13, marginTop: 2 }}>{t.memo}</Text> : null}
                </View>
                <View style={{ alignItems: 'flex-end', marginLeft: 8 }}>
                  <Text style={{ color: t.charged_amount >= 0 ? C.income : C.expense, fontSize: 18, fontWeight: '700' }}>{money(t.charged_amount)}</Text>
                  {t.original_currency && t.original_currency !== 'ILS' && t.original_amount !== null ? (
                    <Text style={{ color: C.textDim, fontSize: 12 }}>{foreign(t.original_amount, t.original_currency)}</Text>
                  ) : null}
                </View>
              </View>

              {proposed ? (
                <View style={{ marginTop: 12 }}>
                  <Label>{t.category_source === 'rule' ? 'Matched by a rule' : "Claude's guess"}</Label>
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
                    <Dot color={proposed.color ?? C.textFaint} size={12} />
                    <Text style={{ color: C.text, fontSize: 16, fontWeight: '700', marginLeft: 8 }}>{proposed.name}</Text>
                  </View>
                  {t.note ? <Text style={{ color: C.textDim, fontSize: 13, marginTop: 4 }}>{t.note}</Text> : null}
                  <View style={{ flexDirection: 'row', marginTop: 12 }}>
                    <Button
                      title="Confirm"
                      style={{ flex: 1 }}
                      onPress={() =>
                        act(t, () => (t.category_source === 'rule' ? api.setCategory(t.id, proposed.id) : api.confirmCategory(t.id)))
                      }
                    />
                    <Button kind="plain" title={open ? 'Cancel' : 'Change'} style={{ marginLeft: 10, paddingHorizontal: 20 }} onPress={() => setChanging(open ? null : t.id)} />
                  </View>
                </View>
              ) : (
                <View style={{ marginTop: 12 }}>
                  <Label>No guess yet, pick one</Label>
                </View>
              )}

              <View style={{ flexDirection: 'row', marginTop: 10 }}>
                <Pressable onPress={() => act(t, () => api.setIgnored(t.id, true))} hitSlop={8} style={{ marginRight: 18 }}>
                  <Text style={{ color: C.textDim, fontWeight: '600' }}>Ignore</Text>
                </Pressable>
                <Pressable onPress={() => router.push(`/txn/${t.id}`)} hitSlop={8}>
                  <Text style={{ color: C.textDim, fontWeight: '600' }}>{t.charged_amount >= 0 ? 'Payback for a shared expense…' : 'Shared expense…'}</Text>
                </Pressable>
              </View>

              {open ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 10, marginHorizontal: -4 }}>
                  {choices.map((c) => (
                    <CategoryChip key={c.id} c={c} selected={c.id === t.category_id} onPress={() => act(t, () => api.setCategory(t.id, c.id))} />
                  ))}
                </View>
              ) : null}
            </Card>
          );
        })}
        </>
      )}
      {items.length > 30 ? <Text style={{ color: C.textDim, textAlign: 'center', marginTop: 16 }}>{items.length - 30} more after these</Text> : null}
    </Screen>
  );
}

const kindOrder = (k: string) => (k === 'expense' ? 0 : k === 'income' ? 1 : 2);
