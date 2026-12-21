import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card, Icon, Label, Screen, TitleBar } from '@/components/ui';
import { accountName, COMPANY, money } from '@/lib/format';
import { isDemo, useStore } from '@/lib/store';
import { supabase } from '@/lib/supabaseApi';
import { useC } from '@/lib/theme';

export default function More() {
  const C = useC();
  const { basics } = useStore();
  const [user, setUser] = useState<{ id: string; email?: string } | null>(null);
  useEffect(() => {
    if (!isDemo) supabase.auth.getUser().then(({ data }) => setUser(data.user ? { id: data.user.id, email: data.user.email } : null));
  }, []);

  const insets = useSafeAreaInsets();
  // Screen measurements, to compare with the iPhone's real size when the layout looks off.
  const screenInfo =
    Platform.OS === 'web' && typeof window !== 'undefined'
      ? `Screen ${window.screen.width}×${window.screen.height} · window ${window.innerWidth}×${window.innerHeight} · visual ${Math.round(window.visualViewport?.height ?? 0)} · doc ${document.documentElement.clientHeight} · app ${document.getElementById('root')?.clientHeight ?? '?'} · insets ${Math.round(insets.top)}/${Math.round(insets.bottom)}${document.documentElement.style.getPropertyValue('--app-height') ? ' · stretched ' + document.documentElement.style.getPropertyValue('--app-height') : ''}`
      : null;
  const lastRun = new Map<string, { at: string; ok: boolean; error: string | null }>();
  for (const r of basics?.scrapeRuns ?? []) if (!lastRun.has(r.company)) lastRun.set(r.company, { at: r.started_at, ok: r.ok, error: r.error_type });

  const link = (title: string, to: string) => (
    <Pressable onPress={() => router.push(to as any)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 13, borderTopWidth: 0.5, borderColor: C.border }}>
      <Text style={{ color: C.text, fontSize: 16, flex: 1 }}>{title}</Text>
      <Icon name="right" color={C.textFaint} size={16} />
    </Pressable>
  );

  return (
    <Screen header={<TitleBar title="More" />}>
      <Card>
        <Label>Accounts</Label>
        {(basics?.accounts ?? []).length === 0 ? (
          <Text style={{ color: C.textDim, marginTop: 8 }}>No accounts yet. They appear after the bank scraper's first run.</Text>
        ) : (
          basics!.accounts.map((a) => {
            const run = lastRun.get(a.company);
            return (
              <View key={a.id} style={{ paddingVertical: 10, borderTopWidth: 0.5, borderColor: C.border, marginTop: 6 }}>
                <View style={{ flexDirection: 'row' }}>
                  <Text style={{ color: C.text, fontSize: 16, flex: 1 }}>{accountName(a)}</Text>
                  {a.balance !== null ? <Text style={{ color: a.balance < 0 ? C.expense : C.text, fontSize: 16, fontWeight: '600' }}>{money(a.balance)}</Text> : null}
                </View>
                {run ? (
                  <Text style={{ color: run.ok ? C.textFaint : C.expense, fontSize: 12, marginTop: 2 }}>
                    {run.ok ? 'Updated' : `Last update failed (${run.error ?? 'error'})`} {new Date(run.at).toLocaleString('en-GB', { timeZone: 'Asia/Jerusalem', dateStyle: 'medium', timeStyle: 'short' })}
                  </Text>
                ) : null}
              </View>
            );
          })
        )}
        {[...lastRun.entries()]
          .filter(([company]) => !(basics?.accounts ?? []).some((a) => a.company === company))
          .map(([company, run]) => (
            <Text key={company} style={{ color: run.ok ? C.textFaint : C.expense, fontSize: 12, marginTop: 6 }}>
              {COMPANY[company] ?? company}: {run.ok ? 'updated' : `failed (${run.error ?? 'error'})`}
            </Text>
          ))}
      </Card>

      <Card style={{ paddingBottom: 2 }}>
        <Label style={{ marginBottom: 6 }}>Settings</Label>
        {link('Categories', '/categories')}
        {link('Fixed costs', '/fixed-costs')}
        {link('Budget plan', '/plan')}
      </Card>

      <Card>
        <Label>Signed in</Label>
        {isDemo ? (
          <Text style={{ color: C.textDim, marginTop: 8 }}>This is the sample version: no sign-in, and nothing you change is saved.</Text>
        ) : (
          <>
            <Text style={{ color: C.text, marginTop: 8, fontSize: 15 }}>{user?.email}</Text>
            <Text selectable style={{ color: C.textFaint, marginTop: 4, fontSize: 12 }}>
              Account id: {user?.id}
            </Text>
            {screenInfo ? <Text style={{ color: C.textFaint, marginTop: 4, fontSize: 11 }}>{screenInfo}</Text> : null}
            <Pressable onPress={() => supabase.auth.signOut()} style={{ marginTop: 14 }}>
              <Text style={{ color: C.expense, fontWeight: '700', fontSize: 15 }}>Sign out</Text>
            </Pressable>
          </>
        )}
      </Card>
    </Screen>
  );
}
