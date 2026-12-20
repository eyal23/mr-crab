import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Button, Card, CategoryChip, Field, Label, Screen, TitleBar } from '@/components/ui';
import { activeFixedCosts } from '@/lib/calc';
import { thisMonth } from '@/lib/dates';
import { money } from '@/lib/format';
import { api, useStore } from '@/lib/store';
import { useC } from '@/lib/theme';
import type { FixedCost } from '@/lib/types';

export default function FixedCosts() {
  const C = useC();
  const { basics, run } = useStore();
  const [editing, setEditing] = useState<Partial<FixedCost> | null>(null);
  const list = basics ? activeFixedCosts(thisMonth(), basics.fixedCosts) : [];
  const total = list.reduce((s, f) => s + f.amount, 0);
  const expenseCats = (basics?.categories ?? []).filter((c) => c.kind === 'expense');

  async function save() {
    if (!editing?.name) return;
    const ok = await run(() =>
      api.saveFixedCost({ id: editing.id ?? null, name: editing.name!, amount: Number(editing.amount ?? 0), category_id: editing.category_id ?? null }),
    );
    if (ok) setEditing(null);
  }

  return (
    <Screen header={<TitleBar title="Fixed costs" back right={<Text style={{ color: C.textDim }}>{money(total)} / month</Text>} />}>
      <Card style={{ paddingHorizontal: 0 }}>
        {list.map((f, i) => (
          <Pressable
            key={f.id}
            onPress={() => setEditing(f)}
            style={{ flexDirection: 'row', paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: i ? 0.5 : 0, borderColor: C.border }}>
            <Text style={{ color: C.text, flex: 1, fontSize: 16 }}>{f.name}</Text>
            <Text style={{ color: C.text, fontSize: 16 }}>{money(f.amount)}</Text>
          </Pressable>
        ))}
        {list.length === 0 ? <Text style={{ color: C.textDim, paddingHorizontal: 14 }}>No fixed costs.</Text> : null}
      </Card>
      {editing ? (
        <Card>
          <Label>{editing.id ? 'Edit' : 'New fixed cost'}</Label>
          <Field label="Name" value={editing.name ?? ''} onChangeText={(name) => setEditing({ ...editing, name })} />
          <Field
            label="Amount per month"
            value={editing.amount !== undefined ? String(editing.amount) : ''}
            onChangeText={(v) => setEditing({ ...editing, amount: Number(v.replace(/[^0-9.]/g, '')) || 0 })}
            keyboardType="decimal-pad"
          />
          <Label style={{ marginTop: 12 }}>Counts under</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6, marginHorizontal: -4 }}>
            {expenseCats.map((c) => (
              <CategoryChip key={c.id} c={c} selected={c.id === editing.category_id} onPress={() => setEditing({ ...editing, category_id: c.id })} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', marginTop: 14 }}>
            <Button title="Save" onPress={save} disabled={!editing.name} style={{ flex: 1 }} />
            <Button kind="plain" title="Cancel" onPress={() => setEditing(null)} style={{ marginLeft: 10 }} />
          </View>
          {editing.id ? (
            <Button
              kind="danger"
              title="Stop this cost from this month"
              style={{ marginTop: 10 }}
              onPress={() => run(() => api.endFixedCost(editing.id!)).then((ok) => ok && setEditing(null))}
            />
          ) : null}
        </Card>
      ) : (
        <Button
          kind="plain"
          title="Add a fixed cost"
          style={{ margin: 12 }}
          onPress={() => setEditing({ name: '', category_id: expenseCats.find((c) => c.name === 'Home')?.id ?? null })}
        />
      )}
    </Screen>
  );
}
