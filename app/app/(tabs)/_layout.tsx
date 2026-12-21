import { Tabs } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/ui';
import { useStore } from '@/lib/store';
import { useC } from '@/lib/theme';

const icon = (name: IconName) =>
  function TabIcon({ color }: { color: import('react-native').ColorValue }) {
    return <Icon name={name} color={String(color)} />;
  };

// On the iPhone home screen the window can stop short of the bottom edge, with the home bar in the
// strip below it (see scripts/web-postbuild.mjs). Then the tab bar needs no home bar spacing.
function useShortWindow() {
  const read = () => Platform.OS === 'web' && typeof document !== 'undefined' && document.documentElement.classList.contains('short-window');
  const [short, setShort] = useState(read);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const update = () => setTimeout(() => setShort(read()), 50);
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return short;
}

export default function TabLayout() {
  const C = useC();
  const insets = useSafeAreaInsets();
  const short = useShortWindow();
  const bottom = short ? 0 : insets.bottom;
  const { reviewCount } = useStore();
  const webBar = Platform.OS === 'web' ? { height: 62 + bottom, paddingTop: 4, paddingBottom: bottom + 4 } : null;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.accent,
        tabBarInactiveTintColor: C.textFaint,
        tabBarStyle: { backgroundColor: C.card, borderTopColor: C.border, borderTopWidth: StyleSheet.hairlineWidth, ...webBar },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        sceneStyle: { backgroundColor: C.bg },
      }}>
      <Tabs.Screen
        name="index"
        options={{ title: 'Review', tabBarIcon: icon('check'), tabBarBadge: reviewCount > 0 ? (reviewCount > 99 ? '99+' : reviewCount) : undefined, tabBarBadgeStyle: { backgroundColor: C.accent } }}
      />
      <Tabs.Screen name="trans" options={{ title: 'Trans.', tabBarIcon: icon('list') }} />
      <Tabs.Screen name="stats" options={{ title: 'Stats', tabBarIcon: icon('pie') }} />
      <Tabs.Screen name="budget" options={{ title: 'Budget', tabBarIcon: icon('wallet') }} />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: icon('more') }} />
    </Tabs>
  );
}
