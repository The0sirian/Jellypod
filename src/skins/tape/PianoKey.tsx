import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, type ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { click } from '../../core/nav';

const HOLD_MS = 500;
const REPEAT_MS = 200;

interface Props {
  label: string;
  text?: string;
  icons?: ComponentProps<typeof Ionicons>['name'][];
  press: () => void;
  hold?: () => void;
  /** Again and again while held, `n` counting up from 0 (instead of `hold`). */
  repeat?: (n: number) => void;
}

/** A tape deck's piano key: it travels down while pressed. */
export function PianoKey({ label, text, icons, press, hold, repeat }: Props) {
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const held = useRef(false);
  const stop = () => { if (timer.current) { clearInterval(timer.current); timer.current = null; } };
  useEffect(() => stop, []);
  return (
    <Pressable
      style={styles.slot}
      accessibilityRole="button"
      accessibilityLabel={label}
      delayLongPress={HOLD_MS}
      onPressIn={() => { held.current = false; click(); }}
      onLongPress={hold || repeat ? () => {
        held.current = true;
        if (hold) return hold();
        let n = 0;
        repeat?.(n);
        timer.current = setInterval(() => repeat?.(++n), REPEAT_MS);
      } : undefined}
      onPressOut={stop}
      onPress={() => { if (!held.current) press(); }}
    >
      {({ pressed }) => (
        <View style={[styles.key, pressed && styles.down]}>
          <LinearGradient colors={['#8f9096', '#e9eaee', '#c3c4ca', '#a9aab1']} locations={[0, 0.12, 0.6, 1]} style={styles.face}>
            {text ? <Text allowFontScaling={false} style={styles.text}>{text}</Text> : null}
            {icons ? <View style={styles.icons}>{icons.map((name) => <Ionicons key={name} name={name} size={17} color="#222226" />)}</View> : null}
          </LinearGradient>
          <View style={[styles.lip, pressed && styles.lipDown]} />
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  slot: { flex: 1 },
  key: { flex: 1, borderRadius: 4, overflow: 'hidden' },
  down: { transform: [{ translateY: 4 }] },
  face: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  lip: { height: 11, backgroundColor: '#74757c', borderTopWidth: 1, borderColor: '#f2f3f6' },
  lipDown: { height: 7 },
  text: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5, color: '#222226' },
  icons: { flexDirection: 'row' },
});
