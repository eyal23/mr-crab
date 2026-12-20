import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Field, StatusStrip } from '@/components/ui';
import { supabase } from '@/lib/supabaseApi';
import { useC } from '@/lib/theme';

// Email + password through Supabase Auth. Creating an account here only gives a sign-in: it sees no
// data until its user id is added to finance.owners.
export function SignIn() {
  const C = useC();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setMsg(null);
    const creds = { email: email.trim(), password };
    const { error, data } = mode === 'in' ? await supabase.auth.signInWithPassword(creds) : await supabase.auth.signUp(creds);
    setBusy(false);
    if (error) setMsg(error.message);
    else if (mode === 'up' && !data.session) setMsg('Check your email to confirm the account, then sign in.');
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: C.bg }}>
      <StatusStrip height={insets.top} />
      <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
        <Text style={{ color: C.accent, fontSize: 34, fontWeight: '800' }}>Mr Crab</Text>
        <Text style={{ color: C.textDim, fontSize: 15, marginTop: 6 }}>Your transactions, categories and budget.</Text>
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
          onSubmitEditing={submit}
        />
        <Button title={mode === 'in' ? 'Sign in' : 'Create account'} onPress={submit} disabled={busy || !email || password.length < 8} style={{ marginTop: 20 }} />
        <Button
          kind="plain"
          title={mode === 'in' ? 'First time? Create an account' : 'I already have an account'}
          onPress={() => setMode(mode === 'in' ? 'up' : 'in')}
          style={{ marginTop: 10 }}
        />
        {msg ? <Text style={{ color: C.textDim, marginTop: 14, textAlign: 'center' }}>{msg}</Text> : null}
      </View>
    </KeyboardAvoidingView>
  );
}
