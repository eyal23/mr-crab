import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, useColorScheme, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SignIn } from '@/components/SignIn';
import { thisMonth } from '@/lib/dates';
import { isDemo, MonthProvider, StoreProvider } from '@/lib/store';
import { useC } from '@/lib/theme';
import { useSession } from '@/lib/useSession';

export { ErrorBoundary } from 'expo-router';

export default function RootLayout() {
  const C = useC();
  const scheme = useColorScheme();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const nav = { ...base, colors: { ...base.colors, background: C.bg, card: C.bg, text: C.text, border: C.border, primary: C.accent } };
  return (
    <SafeAreaProvider>
      <ThemeProvider value={nav}>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <Gate />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function Gate() {
  const C = useC();
  const { session, loading } = useSession();
  if (loading)
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={C.accent} />
      </View>
    );
  if (!isDemo && !session) return <SignIn />;
  return (
    <StoreProvider key={session?.user.id ?? 'demo'}>
      <MonthProvider initial={thisMonth()}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="txn/[id]" options={{ presentation: 'modal' }} />
        </Stack>
      </MonthProvider>
    </StoreProvider>
  );
}
