import { Tabs } from 'expo-router';
import { Platform, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/ui';
import { useStore } from '@/lib/store';
import { useC } from '@/lib/theme';

const icon = (name: IconName) =>
  function TabIcon({ color }: { color: import('react-native').ColorValue }) {
    return <Icon name={name} color={String(color)} />;
  };

export default function TabLayout() {
  const C = useC();
  const insets = useSafeAreaInsets();
  const { reviewCount } = useStore();
  const webBar = Platform.OS === 'web' ? { height: 64 + insets.bottom, paddingTop: 4, paddingBottom: insets.bottom + 4 } : null;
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
