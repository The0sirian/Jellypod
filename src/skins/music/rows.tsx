import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Cover } from './Cover';
import { ACCENT, useMusicColors } from './theme';

/** Every row has this height, so the A–Z strip can jump anywhere in a long list. */
export const ROW_HEIGHT = 64;

interface Props {
  title: string;
  subtitle?: string;
  /** Leave out for a row without a picture. */
  art?: string | null;
  /** A track number in place of the picture. */
  lead?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  playing?: boolean;
  /** Greyed out (an ignored song). */
  dim?: boolean;
  link?: boolean;
  onPress: () => void;
  /** Long press, and a ⋯ button. */
  onMenu?: () => void;
}

export function Row({ title, subtitle, art, lead, icon, playing, dim, link, onPress, onMenu }: Props) {
  const c = useMusicColors();
  return (
    <Pressable onPress={onPress} onLongPress={onMenu} style={({ pressed }) => [styles.row, dim && { opacity: 0.4 }, pressed && { backgroundColor: c.fill }]}>
      {art !== undefined ? <Cover uri={art} size={48} /> : null}
      {lead !== undefined ? <Text style={[styles.lead, { color: c.muted }]}>{lead}</Text> : null}
      {icon ? <Ionicons name={icon} size={24} color={ACCENT} /> : null}
      <View style={[styles.texts, { borderBottomColor: c.line }]}>
        <View style={styles.words}>
          <Text numberOfLines={1} style={[styles.title, { color: playing ? ACCENT : c.text }]}>{title}</Text>
          {subtitle ? <Text numberOfLines={1} style={[styles.subtitle, { color: c.muted }]}>{subtitle}</Text> : null}
        </View>
        {playing ? <Ionicons name="volume-medium" size={16} color={ACCENT} /> : null}
        {onMenu ? (
          <Pressable onPress={onMenu} hitSlop={12} accessibilityLabel={`More for ${title}`}>
            <Ionicons name="ellipsis-horizontal" size={18} color={c.text} />
          </Pressable>
        ) : null}
        {link ? <Ionicons name="chevron-forward" size={18} color={c.muted} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { height: ROW_HEIGHT, flexDirection: 'row', alignItems: 'center', paddingLeft: 20, gap: 12 },
  lead: { width: 24, fontSize: 15, textAlign: 'center' },
  texts: { flex: 1, height: '100%', flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 28, borderBottomWidth: StyleSheet.hairlineWidth },
  words: { flex: 1 },
  title: { fontSize: 17 },
  subtitle: { fontSize: 14 },
});
