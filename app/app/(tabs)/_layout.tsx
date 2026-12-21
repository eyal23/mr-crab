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

// On the iPhone home screen, iOS can lay the page out shorter than the screen and cover the rest
// with a strip that holds the home bar. When the app's own box is shorter than the screen, the tab
// bar needs no home bar spacing. Measured from the app's box, since window.innerHeight can still
// report the full screen there.
function useShortWindow() {
  const read = () => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
    if (!document.documentElement.classList.contains('standalone')) return false;
    const root = document.getElementById('root');
    if (!root) return false;
    const portrait = window.innerHeight >= window.innerWidth;
    const full = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    return full - root.getBoundingClientRect().height > 20;
  };
  const [short, setShort] = useState(read);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const update = () => setTimeout(() => setShort(read()), 50);
    update();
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
