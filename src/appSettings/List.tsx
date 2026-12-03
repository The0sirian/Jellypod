import { Ionicons } from '@expo/vector-icons';
import { Children, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, useColorScheme, View } from 'react-native';

/** The grouped list of the iOS Settings app, in the phone's light or dark mode. It belongs to no skin. */
export function useColors() {
  const dark = useColorScheme() === 'dark';
  return dark
    ? { bg: '#000000', row: '#1c1c1e', text: '#ffffff', muted: '#8e8e93', line: '#38383a', tint: '#0a84ff', bad: '#ff453a' }
    : { bg: '#f2f2f7', row: '#ffffff', text: '#000000', muted: '#6c6c70', line: '#c6c6c8', tint: '#007aff', bad: '#ff3b30' };
}

export function List({ children }: { children: ReactNode }) {
  const c = useColors();
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={styles.list} contentInsetAdjustmentBehavior="automatic">
      {children}
    </ScrollView>
  );
}

export function Section({ title, children }: { title?: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.section}>
      {title ? <Text style={[styles.heading, { color: c.muted }]}>{title}</Text> : null}
      <View style={[styles.group, { backgroundColor: c.row }]}>
        {Children.toArray(children).map((child, i) => (
          <View key={i} style={i ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line } : null}>{child}</View>
        ))}
      </View>
    </View>
  );
}

interface RowProps {
  label: string;
  value?: string;
  onPress?: () => void;
  /** Shows the arrow of a row that opens another screen. */
  link?: boolean;
  checked?: boolean;
  /** 'action' is blue, 'destructive' red. */
  tone?: 'action' | 'destructive';
  disabled?: boolean;
}

export function Row({ label, value, onPress, link, checked, tone, disabled }: RowProps) {
  const c = useColors();
  const color = disabled ? c.muted : tone === 'destructive' ? c.bad : tone === 'action' ? c.tint : c.text;
  return (
    <Pressable disabled={disabled || !onPress} onPress={onPress} style={({ pressed }) => [styles.row, pressed && { backgroundColor: c.line }]}>
      <Text numberOfLines={1} style={[styles.label, { color }]}>{label}</Text>
      {value ? <Text numberOfLines={1} style={[styles.value, { color: c.muted }]}>{value}</Text> : null}
      {checked ? <Ionicons name="checkmark" size={20} color={c.tint} /> : null}
      {link ? <Ionicons name="chevron-forward" size={18} color={c.muted} /> : null}
    </Pressable>
  );
}

export function SwitchRow({ label, on, onChange, disabled }: { label: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  const c = useColors();
  return (
    <View style={styles.row}>
      <Text numberOfLines={1} style={[styles.label, { color: disabled ? c.muted : c.text }]}>{label}</Text>
      <Switch value={on} onValueChange={onChange} disabled={disabled} />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingBottom: 40 },
  section: { marginBottom: 24 },
  heading: { fontSize: 13, marginLeft: 16, marginBottom: 6 },
  group: { borderRadius: 12, overflow: 'hidden' },
  row: { minHeight: 46, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 8 },
  label: { flex: 1, fontSize: 17 },
  value: { fontSize: 17, maxWidth: '55%' },
});
