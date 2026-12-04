import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { registerOverlayInput } from '../../core/nav';
import { useThemedStyles, type Palette } from './theme';

export interface GameChoice { label: string; run: () => void }

/** The pause box of a game. It takes the wheel while it is up; MENU is the same as the first choice (carry on). */
export function GameMenu({ title, choices }: { title: string; choices: GameChoice[] }) {
  const { styles, palette } = useThemedStyles(makeStyles);
  const [selected, setSelected] = useState(0);
  const latest = useRef({ choices, selected });
  useEffect(() => { latest.current = { choices, selected }; });

  useEffect(() => {
    registerOverlayInput({
      scroll: (d) => setSelected((s) => Math.max(0, Math.min(latest.current.choices.length - 1, s + Math.sign(d)))),
      select: () => latest.current.choices[latest.current.selected].run(),
      adjust: () => true,
      close: () => latest.current.choices[0].run(),
    });
    return () => registerOverlayInput(null);
  }, []);

  return (
    <View style={styles.backdrop}>
      <View style={styles.panel}>
        <Text style={styles.title}>{title}</Text>
        {choices.map((c, i) => (
          <Pressable key={c.label} style={styles.row} onPress={c.run}>
            {i === selected ? <LinearGradient colors={palette.highlight} style={StyleSheet.absoluteFill} /> : null}
            <Text style={[styles.label, i === selected && styles.light]}>{c.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const makeStyles = (p: Palette) => StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  panel: { width: '78%', backgroundColor: p.bg, borderWidth: 1, borderColor: p.panelBorder },
  title: { fontSize: 15, fontWeight: '700', color: p.titleText, textAlign: 'center', paddingVertical: 8 },
  row: { height: 32, justifyContent: 'center', paddingHorizontal: 12 },
  label: { fontSize: 16, fontWeight: '700', color: p.text },
  light: { color: '#fff' },
});
