import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

let booted = false;

/** The classic start-up screen, over the display, once per launch. */
export function BootScreen() {
  const [shown, setShown] = useState(!booted);
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => { booted = true; setShown(false); }, 1400);
    return () => clearTimeout(timer);
  }, [shown]);
  if (!shown) return null;
  return (
    <View style={styles.screen}>
      <Ionicons name="logo-apple" size={72} color="#c7c7cc" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
});
