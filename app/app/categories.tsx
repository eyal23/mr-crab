import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Button, Card, Dot, Field, Label, Screen, Segmented, TitleBar } from '@/components/ui';
import { api, useStore } from '@/lib/store';
import { useC } from '@/lib/theme';
import type { Category, Kind } from '@/lib/types';

const COLORS = ['#E8684A', '#9270CA', '#5B8FF9', '#5AD8A6', '#6DC8EC', '#FF9D4D', '#269A99', '#F6BD16', '#FF99C3', '#A0A7B4', '#2F6FED', '#8C8C8C'];
const KINDS: [Kind, string][] = [['expense', 'Spending'], ['income', 'Income'], ['excluded', 'Left out']];

export default function Categories() {
  const C = useC();
  const { basics, run } = useStore();
  const [editing, setEditing] = useState<Partial<Category> | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function save() {
    if (!editing?.name?.trim()) return;
    const ok = await run(() => api.saveCategory({ id: editing.id ?? null, name: editing.name!, kind: editing.kind ?? 'expense', color: editing.color ?? null }));
    if (ok) setEditing(null);
  }

  return (
    <Screen header={<TitleBar title="Categories" back />}>
      {KINDS.map(([kind, label]) => (
        <Card key={kind} style={{ paddingHorizontal: 0 }}>
          <Label style={{ marginHorizontal: 14 }}>{label}</Label>
          {kind === 'excluded' ? (
            <Text style={{ color: C.textFaint, fontSize: 12, marginHorizontal: 14, marginTop: 4 }}>Not counted as spending or income, so nothing is counted twice.</Text>
          ) : null}
          {(basics?.categories ?? [])
            .filter((c) => c.kind === kind)
            .map((c) => (
              <Pressable
                key={c.id}
                onPress={() => {
                  setEditing(c);
                  setConfirmDelete(false);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: 0.5, borderColor: C.border, marginTop: 6 }}>
                <Dot color={c.color ?? C.textFaint} size={12} />
                <Text style={{ color: C.text, fontSize: 16, marginLeft: 10 }}>{c.name}</Text>
              </Pressable>
            ))}
        </Card>
      ))}
      {editing ? (
        <Card>
          <Label>{editing.id ? 'Edit category' : 'New category'}</Label>
          <Field label="Name" value={editing.name ?? ''} onChangeText={(name) => setEditing({ ...editing, name })} />
          <View style={{ marginTop: 12, marginHorizontal: -14 }}>
            <Segmented<Kind> value={editing.kind ?? 'expense'} options={KINDS} onChange={(kind) => setEditing({ ...editing, kind })} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 12 }}>
            {COLORS.map((col) => (
              <Pressable
                key={col}
                onPress={() => setEditing({ ...editing, color: col })}
                style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: col, margin: 5, borderWidth: 3, borderColor: editing.color === col ? C.text : 'transparent' }}
              />
            ))}
          </View>
          <View style={{ flexDirection: 'row', marginTop: 14 }}>
            <Button title="Save" onPress={save} disabled={!editing.name?.trim()} style={{ flex: 1 }} />
            <Button kind="plain" title="Cancel" onPress={() => setEditing(null)} style={{ marginLeft: 10 }} />
          </View>
          {editing.id ? (
            <Button
              kind="danger"
              title={confirmDelete ? 'Tap again to delete. Its transactions go back to Review.' : 'Delete category'}
              style={{ marginTop: 10 }}
              onPress={() => (confirmDelete ? run(() => api.deleteCategory(editing.id!)).then((ok) => ok && setEditing(null)) : setConfirmDelete(true))}
            />
          ) : null}
        </Card>
      ) : (
        <Button kind="plain" title="Add a category" style={{ margin: 12 }} onPress={() => setEditing({ name: '', kind: 'expense', color: COLORS[0] })} />
      )}
    </Screen>
  );
}
