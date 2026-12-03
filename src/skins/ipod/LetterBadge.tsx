import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

/** Fast scrolling: this many notches within this many milliseconds counts as fast. */
const FAST_NOTCHES = 3;
const FAST_WINDOW_MS = 350;
/** How long the letter stays after the wheel stops. */
const FAST_HIDE_MS = 700;

/**
 * Tells when the wheel is being spun fast, for the letter indicator. Call `noteScroll(step)` on every wheel
 * notch (`step` is how many items it moved: a notch that already jumps several items counts as fast at once).
 */
export function useFastScroll() {
  const [fast, setFast] = useState(false);
  const recent = useRef<number[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const noteScroll = useCallback((step = 1) => {
    const now = Date.now();
    recent.current = [...recent.current.filter((t) => now - t < FAST_WINDOW_MS), now];
    if (step < 2 && recent.current.length < FAST_NOTCHES) return;
    setFast(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { setFast(false); recent.current = []; }, FAST_HIDE_MS);
  }, []);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return { fast, noteScroll };
}

// The letter a name is filed under lives in sorting.ts (Download All uses it too); re-exported for the views.
export { indexChar } from '../../core/sorting';

/** A big letter in a dark rounded square in the middle of the screen, over the list or the covers. */
export function LetterBadge({ letter }: { letter: string }) {
  return (
    <View pointerEvents="none" style={styles.layer}>
      <View style={styles.box}>
        <Text style={styles.text}>{letter}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  box: {
    width: 92, height: 92, borderRadius: 18,
    backgroundColor: 'rgba(12,12,16,0.78)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center', justifyContent: 'center',
  },
  text: { color: '#fff', fontSize: 60, fontWeight: '700' },
});
