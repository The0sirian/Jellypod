import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { MemberVolume } from '../../core/speakerGroup';
import { ProgressBar } from './drawn';
import { useThemedStyles, type Palette } from './theme';

/** The bars of a speaker group: row 0 is all together, then one per speaker. */
export function GroupVolume({ members, selected, onSelect }: { members: MemberVolume[]; selected: number; onSelect: (row: number) => void }) {
  const { styles } = useThemedStyles(makeStyles);
  const all = members.reduce((sum, m) => sum + m.volume, 0) / (members.length || 1);
  const rows = [{ id: 'all', name: 'All', volume: all }, ...members];
  // As many rows as fit, the chosen one always among them.
  const first = Math.max(0, Math.min(selected - 2, rows.length - 4));
  return (
    <View style={styles.panel}>
      {members.length ? rows.slice(first, first + 4).map((r, i) => (
        <Pressable key={r.id} style={[styles.row, first + i === selected && styles.on]} onPress={() => onSelect(first + i)}>
          <Text numberOfLines={1} style={styles.name}>{r.name}</Text>
          <ProgressBar fraction={r.volume} knob={first + i === selected} style={styles.bar} />
          <Text style={styles.percent}>{Math.round(r.volume * 100)}%</Text>
        </Pressable>
      )) : <Text style={styles.name}>Loading…</Text>}
    </View>
  );
}

const makeStyles = (p: Palette) => StyleSheet.create({
  panel: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: p.bg, justifyContent: 'center', padding: 8, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 4, borderRadius: 4, borderWidth: 1, borderColor: 'transparent' },
  on: { borderColor: p.accent },
  name: { width: 80, fontSize: 12, fontWeight: '700', color: p.text },
  bar: { flex: 1 },
  percent: { width: 34, textAlign: 'right', fontSize: 11, fontWeight: '700', color: p.muted },
});
