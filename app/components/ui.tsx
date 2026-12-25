import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { addMonths, monthLabel, shortMonth } from '@/lib/dates';
import { sharedStatus } from '@/lib/calc';
import { accountName, foreign, money } from '@/lib/format';
import { isDemo, useMonth } from '@/lib/store';
import { useC } from '@/lib/theme';
import type { Category, Txn } from '@/lib/types';

// ---------- icons (simple strokes, so no icon font is needed) ----------
const PATHS = {
  check: 'M5 12.5l4.5 4.5L19 7.5',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  pie: 'M12 3a9 9 0 109 9h-9z M14 2.5A8 8 0 0121.5 10H14z',
  wallet: 'M3 7h15a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2zM3 7l12-3v3M16 13.5h.01',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
} as const;
export type IconName = keyof typeof PATHS;
export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={PATHS[name]} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// ---------- layout ----------
export function Screen({ children, scroll = true, header }: { children: ReactNode; scroll?: boolean; header?: ReactNode }) {
  const C = useC();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <StatusStrip height={insets.top} />
      {isDemo ? <DemoBanner /> : null}
      {header}
      {scroll ? (
        <ScrollView contentContainerStyle={{ paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        children
      )}
    </View>
  );
}

// The area behind the iPhone status bar. Its text is white (black-translucent), so the strip is the
// accent colour in light mode and the page colour in dark mode.
export function StatusStrip({ height }: { height: number }) {
  const C = useC();
  const dark = useColorScheme() === 'dark';
  if (!height) return null;
  return <View style={{ height, backgroundColor: dark ? C.bg : C.accent }} />;
}

function DemoBanner() {
  const C = useC();
  return (
    <View style={{ backgroundColor: C.warn, paddingVertical: 4, alignItems: 'center' }}>
      <Text style={{ color: '#1C1D21', fontSize: 12, fontWeight: '700' }}>Sample data, not your real accounts</Text>
    </View>
  );
}

export function TitleBar({ title, right, back }: { title: string; right?: ReactNode; back?: boolean }) {
  const C = useC();
  return (
    <View style={[s.titleBar, { borderBottomColor: C.border }]}>
      {back ? (
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12} style={{ marginRight: 8 }}>
          <Icon name="left" color={C.text} />
        </Pressable>
      ) : null}
      <Text style={[s.title, { color: C.text }]} numberOfLines={1}>
        {title}
      </Text>
      <View style={{ flex: 1 }} />
      {right}
    </View>
  );
}

export function MonthHeader({ right }: { right?: ReactNode }) {
  const C = useC();
  const { month, setMonth } = useMonth();
  return (
    <View style={[s.titleBar, { borderBottomColor: C.border }]}>
      <Pressable onPress={() => setMonth(addMonths(month, -1))} hitSlop={12} accessibilityLabel="Previous month">
        <Icon name="left" color={C.text} />
      </Pressable>
      <Text style={[s.title, { color: C.text, marginHorizontal: 10, minWidth: 140, textAlign: 'center' }]}>{monthLabel(month)}</Text>
      <Pressable onPress={() => setMonth(addMonths(month, 1))} hitSlop={12} accessibilityLabel="Next month">
        <Icon name="right" color={C.text} />
      </Pressable>
      <View style={{ flex: 1 }} />
      {right}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const C = useC();
  return <View style={[{ backgroundColor: C.card, borderRadius: 14, marginHorizontal: 12, marginTop: 12, padding: 14 }, style]}>{children}</View>;
}

export function Label({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  const C = useC();
  return <Text style={[{ color: C.textDim, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 }, style]}>{children}</Text>;
}

export function Summary({ income, expense, total }: { income: number; expense: number; total: number }) {
  const C = useC();
  const cell = (label: string, value: string, color: string) => (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={{ color: C.textDim, fontSize: 12 }}>{label}</Text>
      <Text style={{ color, fontSize: 15, fontWeight: '700', marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
  return (
    <View style={[s.summary, { borderBottomColor: C.border, backgroundColor: C.card }]}>
      {cell('Income', money(income, { whole: true }), C.income)}
      {cell('Expenses', money(expense, { whole: true }), C.expense)}
      {cell('Total', money(total, { whole: true }), C.text)}
    </View>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const C = useC();
  return (
    <View style={[s.seg, { borderBottomColor: C.border }]}>
      {options.map(([v, label]) => {
        const on = v === value;
        return (
          <Pressable key={v} onPress={() => onChange(v)} style={[s.segItem, on && { borderBottomColor: C.accent }]}>
            <Text style={{ color: on ? C.text : C.textDim, fontWeight: on ? '700' : '500', fontSize: 14 }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Dot({ color, size = 10 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

export function CategoryChip({ c, selected, onPress, big }: { c: Category; selected?: boolean; onPress: () => void; big?: boolean }) {
  const C = useC();
  return (
    <Pressable
      onPress={onPress}
      style={[
        s.chip,
        { backgroundColor: selected ? C.accentSoft : C.chip, borderColor: selected ? C.accent : 'transparent' },
        big && { paddingVertical: 10, paddingHorizontal: 14 },
      ]}>
      <Dot color={c.color ?? C.textFaint} />
      <Text style={{ color: C.text, marginLeft: 6, fontSize: big ? 15 : 13, fontWeight: selected ? '700' : '500' }}>{c.name}</Text>
    </Pressable>
  );
}

export function Button({ title, onPress, kind = 'primary', disabled, style }: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'plain' | 'danger';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const C = useC();
  const bg = kind === 'primary' ? C.accent : 'transparent';
  const fg = kind === 'primary' ? '#FFFFFF' : kind === 'danger' ? C.expense : C.accent;
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      style={[{ backgroundColor: bg, opacity: disabled ? 0.5 : 1, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center' }, kind !== 'primary' && { borderWidth: 1, borderColor: C.border }, style]}>
      <Text style={{ color: fg, fontWeight: '700', fontSize: 15 }}>{title}</Text>
    </Pressable>
  );
}

export function Field(props: React.ComponentProps<typeof TextInput> & { label: string }) {
  const C = useC();
  const { label, style, ...rest } = props;
  return (
    <View style={{ marginTop: 12 }}>
      <Label>{label}</Label>
      <TextInput
        placeholderTextColor={C.textFaint}
        {...rest}
        style={[{ color: C.text, backgroundColor: C.chip, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, marginTop: 6 }, style]}
      />
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  const C = useC();
  return <Text style={{ color: C.textDim, textAlign: 'center', marginTop: 40, marginHorizontal: 24, fontSize: 15, lineHeight: 21 }}>{text}</Text>;
}

export function ErrorText({ text }: { text: string | null }) {
  const C = useC();
  if (!text) return null;
  return <Text style={{ color: C.expense, margin: 12 }}>{text}</Text>;
}

// One transaction line, Money Manager style: category on the left, description and account, amount on the right.
export function TxnRow({ t, cats, onPress }: { t: Txn; cats: Map<number, Category>; onPress?: () => void }) {
  const C = useC();
  const c = t.category_id !== null ? cats.get(t.category_id) : undefined;
  const muted = t.ignored || c?.kind === 'excluded' || t.payback_for !== null;
  const color = muted ? C.textFaint : t.charged_amount >= 0 ? C.income : C.expense;
  const tag = txnTag(t);
  const spread = spreadTag(t);
  return (
    <Pressable onPress={onPress ?? (() => router.push(`/txn/${t.id}`))} style={[s.row, { borderTopColor: C.border }, t.ignored && { opacity: 0.6 }]}>
      <View style={{ width: 96, flexDirection: 'row', alignItems: 'center' }}>
        <Dot color={c?.color ?? C.textFaint} size={8} />
        <Text style={{ color: c ? C.textDim : C.textFaint, fontSize: 12, marginLeft: 5, flexShrink: 1 }} numberOfLines={2}>
          {c?.name ?? 'No category'}
          {c && !t.verified && !t.ignored && t.payback_for === null ? ' ?' : ''}
        </Text>
      </View>
      <View style={{ flex: 1, marginHorizontal: 8 }}>
        <Text style={{ color: C.text, fontSize: 15 }} numberOfLines={1}>
          {t.description}
        </Text>
        <Text style={{ color: C.textFaint, fontSize: 12, marginTop: 2 }} numberOfLines={1}>
          {accountName({ company: t.company, label: t.account_label, account_last4: t.account_last4 })}
          {t.installment_total && t.installment_total > 1 ? ` · ${t.installment_no}/${t.installment_total}` : ''}
          {t.status === 'pending' ? ' · pending' : ''}
          {t.original_currency && t.original_currency !== 'ILS' && t.original_amount !== null ? ` · ${foreign(t.original_amount, t.original_currency)}` : ''}
        </Text>
        {tag || spread ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 4, gap: 4 }}>
            {[tag, spread].filter((x): x is NonNullable<typeof tag> => x !== null).map((x) => (
              <View key={x.text} style={{ backgroundColor: x.tone === 'ok' ? C.ok : x.tone === 'warn' ? C.warn : C.chip, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1 }}>
                <Text style={{ color: x.tone === 'plain' ? C.textDim : '#1C1D21', fontSize: 11, fontWeight: '700' }}>{x.text}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
      <Text style={{ color, fontSize: 15, fontWeight: '600', textDecorationLine: t.ignored ? 'line-through' : 'none' }}>{money(t.charged_amount)}</Text>
    </Pressable>
  );
}

// The label for a transaction spread over months: on a month's share, which month of how many;
// on the real payment, the months it covers.
export function spreadTag(t: Txn): { text: string; tone: 'plain' } | null {
  if (t.portion) return { text: `Month ${t.portion.n} of ${t.portion.of} · ${money(t.portion.full)} total`, tone: 'plain' };
  if (!t.spread_months || !t.spread_start || !t.spread_end) return null;
  return { text: `Spread ${shortMonth(t.spread_start)}–${shortMonth(t.spread_end)} (${t.spread_months} months)`, tone: 'plain' };
}

// The small label under a transaction: ignored, payback, or how a shared expense stands.
export function txnTag(t: Txn): { text: string; tone: 'ok' | 'warn' | 'plain' } | null {
  if (t.ignored) return { text: 'Ignored', tone: 'plain' };
  if (t.payback_for !== null) return { text: 'Payback for a shared expense', tone: 'plain' };
  if (!t.shared) return null;
  const st = sharedStatus(t);
  if (st.resolved) return { text: `Shared · resolved, ${money(st.back)} back`, tone: 'ok' };
  if (st.open !== null) return { text: `Shared · ${money(st.open)} still owed`, tone: 'warn' };
  return { text: st.back > 0 ? `Shared · ${money(st.back)} back` : 'Shared', tone: 'warn' };
}

// Donut chart for category shares.
export function Donut({ parts, size = 200, thickness = 34 }: { parts: { color: string; value: number }[]; size?: number; thickness?: number }) {
  const C = useC();
  const total = parts.reduce((a, p) => a + p.value, 0);
  const r = (size - thickness) / 2;
  const circ = 2 * Math.PI * r;
  let offset = 0;
  return (
    <Svg width={size} height={size}>
      <Circle cx={size / 2} cy={size / 2} r={r} stroke={C.chip} strokeWidth={thickness} fill="none" />
      {total > 0 &&
        parts.map((p, i) => {
          const len = (p.value / total) * circ;
          const el = (
            <Circle
              key={i}
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={p.color}
              strokeWidth={thickness}
              fill="none"
              strokeDasharray={`${Math.max(len - 1.5, 0.01)} ${circ}`}
              strokeDashoffset={-offset}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          );
          offset += len;
          return el;
        })}
    </Svg>
  );
}

// Budget bar: filled share of the budget, a tick for how far through the month we are.
export function BudgetBar({ spent, budget, monthShare, color }: { spent: number; budget: number; monthShare: number | null; color: string }) {
  const C = useC();
  const share = budget > 0 ? Math.min(spent / budget, 1) : spent > 0 ? 1 : 0;
  const over = budget > 0 && spent > budget;
  return (
    <View style={{ height: 8, borderRadius: 4, backgroundColor: C.chip, marginTop: 8, overflow: 'hidden' }}>
      <View style={{ width: `${share * 100}%`, height: 8, backgroundColor: over ? C.expense : color }} />
      {monthShare !== null ? (
        <View style={{ position: 'absolute', left: `${monthShare * 100}%`, top: 0, bottom: 0, width: 2, backgroundColor: C.text, opacity: 0.45 }} />
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  titleBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, height: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontSize: 18, fontWeight: '700' },
  summary: { flexDirection: 'row', paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  seg: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 11, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  chip: { flexDirection: 'row', alignItems: 'center', borderRadius: 18, paddingVertical: 7, paddingHorizontal: 11, margin: 4, borderWidth: 1.5 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, paddingHorizontal: 14, borderTopWidth: StyleSheet.hairlineWidth },
});
