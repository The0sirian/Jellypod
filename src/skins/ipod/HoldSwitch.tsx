import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';

/** The iPod's Hold switch: orange shows when it is on. Low on the body, where a thumb reaches it. */
export function HoldSwitch({ on, onChange, color }: { on: boolean; onChange: (on: boolean) => void; color: string }) {
  return (
    <Pressable style={styles.hold} onPress={() => onChange(!on)} hitSlop={12}
      accessibilityRole="switch" accessibilityLabel="Hold" accessibilityState={{ checked: on }}>
      <Text style={[styles.label, { color }]}>HOLD</Text>
      <View style={styles.slot}>
        {on ? <View style={styles.orange} /> : null}
        <LinearGradient colors={['#f4f4f6', '#b9b9c0']} style={[styles.knob, { left: on ? 18 : 1 }]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hold: { position: 'absolute', right: 0, bottom: 0, alignItems: 'center', gap: 2 },
  label: { fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  slot: { width: 36, height: 14, borderRadius: 7, backgroundColor: '#222', overflow: 'hidden', borderWidth: 1, borderColor: '#00000055' },
  orange: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 18, backgroundColor: '#ff8a00' },
  knob: { position: 'absolute', top: 0, width: 16, height: 12, borderRadius: 6 },
});
