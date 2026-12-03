import { useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';

/** The thick bar of Now Playing: drag or tap. value is 0..1; onDone gets where the finger left it. */
export function Slider({ value, label, onChange, onDone }: { value: number; label: string; onChange?: (v: number) => void; onDone?: (v: number) => void }) {
  const bar = useRef<ComponentRef<typeof View>>(null);
  const place = useRef({ left: 0, width: 1, at: 0 });
  const [dragged, setDragged] = useState<number | null>(null);
  const shown = Math.max(0, Math.min(1, dragged ?? value));

  const move = (pageX: number) => {
    const at = Math.max(0, Math.min(1, (pageX - place.current.left) / place.current.width));
    place.current.at = at;
    setDragged(at);
    onChange?.(at);
  };
  const start = (e: GestureResponderEvent) => {
    const x = e.nativeEvent.pageX;
    bar.current?.measureInWindow((left: number, _top: number, width: number) => {
      place.current = { left, width: width || 1, at: 0 };
      move(x);
    });
  };
  const end = () => {
    onDone?.(place.current.at);
    setDragged(null);
  };

  return (
    <View
      accessibilityRole="adjustable" accessibilityLabel={label}
      style={styles.touch}
      onStartShouldSetResponder={() => true}
      // Keeps a sideways drag from turning into the sheet's swipe to close.
      onResponderTerminationRequest={() => false}
      onResponderGrant={start}
      onResponderMove={(e) => move(e.nativeEvent.pageX)}
      onResponderRelease={end}
      onResponderTerminate={() => setDragged(null)}
    >
      <View ref={bar} style={[styles.track, dragged !== null && styles.grown]} pointerEvents="none">
        <View style={[styles.fill, { width: `${shown * 100}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  touch: { height: 28, justifyContent: 'center' },
  track: { height: 7, borderRadius: 4, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.25)' },
  grown: { height: 12, borderRadius: 6 },
  fill: { height: '100%', backgroundColor: 'rgba(255,255,255,0.8)' },
});
