import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { ipodSettingsStore } from './settings';

/** Space between the end of the text and the repeated copy, in points. */
const GAP = 40;
/** Scroll speed in points per second. */
const SPEED = 28;
/** Pause before each scroll, in milliseconds. */
const PAUSE_MS = 1800;

/**
 * One line of text that scrolls sideways when it doesn't fit, like the iPod's Now Playing:
 * pause, scroll left until the repeated copy lines up, jump back seamlessly, repeat.
 * Or, with the "back and forth" setting: scroll to the end, pause, scroll back.
 * Text that fits stays still.
 */
export function MarqueeText({ children, style }: { children: string | undefined; style?: StyleProp<TextStyle> }) {
  const [boxWidth, setBoxWidth] = useState(0);
  const [textWidth, setTextWidth] = useState(0);
  const [offset] = useState(() => new Animated.Value(0));
  const overflows = boxWidth > 0 && textWidth > boxWidth + 1;
  const bounce = ipodSettingsStore.use((s) => s.textScroll) === 'bounce';

  useEffect(() => {
    offset.setValue(0);
    if (!overflows) return;
    const distance = bounce ? textWidth - boxWidth : textWidth + GAP;
    const move = (toValue: number, duration: number) =>
      Animated.timing(offset, { toValue, duration, easing: Easing.linear, useNativeDriver: true });
    const time = (distance / SPEED) * 1000;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(PAUSE_MS),
        move(-distance, time),
        // Back and forth: wait at the end, then travel back. Otherwise jump: the copy is in exactly this spot.
        ...(bounce ? [Animated.delay(PAUSE_MS), move(0, time)] : [move(0, 0)]),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [overflows, textWidth, boxWidth, bounce, offset, children]);

  return (
    <View style={styles.box} onLayout={(e) => setBoxWidth(e.nativeEvent.layout.width)}>
      <Animated.View style={[styles.row, { transform: [{ translateX: offset }] }]}>
        {/* Measured at its natural width: the row doesn't let it shrink or wrap. */}
        <Text style={style} numberOfLines={1} onLayout={(e) => setTextWidth(e.nativeEvent.layout.width)}>
          {children}
        </Text>
        {overflows && !bounce ? <Text style={[style, { marginLeft: GAP }]} numberOfLines={1}>{children}</Text> : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden', alignSelf: 'stretch' },
  // Wide enough that the text is measured at its full natural width instead of being cut to the box.
  row: { flexDirection: 'row', alignSelf: 'flex-start', width: 4000 },
});
