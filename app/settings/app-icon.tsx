import { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useColors } from '../../src/appSettings/List';
import { alternateName, DESIGN_NAMES, iconName, parseIcon, type IconChoice } from '../../src/core/appIcon';
import { ICON_COLOURS, ICON_DESIGNS, ICON_PREVIEWS } from '../../src/core/iconCatalog';
import { settingsStore, updateSettings } from '../../src/core/settings';
import { appIconNames, setAppIcon } from '../../src/player/nativeGapless';

/** Choose a design, light or dark, and a colour; the icon changes when the button is pressed. */
export default function AppIcon() {
  const c = useColors();
  const stored = settingsStore.use((s) => s.appIcon ?? null);
  const [choice, setChoice] = useState<IconChoice>(() => parseIcon(stored));
  const current = iconName(choice) === iconName(parseIcon(stored));
  const available = appIconNames().length > 0;

  const apply = () => {
    const name = alternateName(choice);
    // iOS shows its own short message when the icon changes.
    setAppIcon(name).then(() => updateSettings({ appIcon: name }))
      .catch((e) => Alert.alert('Could not change the icon', e instanceof Error ? e.message : String(e)));
  };

  const segment = <T extends string>(values: readonly T[], selected: T, label: (v: T) => string, pick: (v: T) => void) => (
    <View style={[styles.segments, { backgroundColor: c.line }]}>
      {values.map((v) => (
        <Pressable key={v} onPress={() => pick(v)} accessibilityState={{ selected: v === selected }}
          style={[styles.segment, v === selected && { backgroundColor: c.row }]}>
          <Text style={{ color: c.text, fontSize: 15, fontWeight: v === selected ? '600' : '400' }}>{label(v)}</Text>
        </Pressable>
      ))}
    </View>
  );

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={styles.page} contentInsetAdjustmentBehavior="automatic">
      <Image source={ICON_PREVIEWS[iconName(choice)]} style={styles.preview} />
      {segment(ICON_DESIGNS, choice.design, (d) => DESIGN_NAMES[d], (design) => setChoice({ ...choice, design }))}
      {segment(['Light', 'Dark'] as const, choice.variant, (v) => v, (variant) => setChoice({ ...choice, variant }))}
      <View style={styles.colours}>
        {Object.entries(ICON_COLOURS).map(([name, colour]) => (
          <Pressable key={name} onPress={() => setChoice({ ...choice, colour: name })}
            accessibilityLabel={name} accessibilityState={{ selected: name === choice.colour }}
            style={[styles.ring, { borderColor: name === choice.colour ? c.tint : 'transparent' }]}>
            <View style={[styles.swatch, { backgroundColor: colour, borderColor: c.line }]} />
          </Pressable>
        ))}
      </View>
      <Text style={{ color: c.muted }}>{choice.colour}</Text>
      <Pressable onPress={apply} disabled={current || !available} style={[styles.button, { backgroundColor: current || !available ? c.line : c.tint }]}>
        <Text style={styles.buttonText}>{current ? 'Current Icon' : 'Use This Icon'}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { alignItems: 'center', padding: 20, paddingBottom: 40, gap: 16 },
  preview: { width: 160, height: 160, borderRadius: 36 },
  segments: { flexDirection: 'row', alignSelf: 'stretch', borderRadius: 9, padding: 2 },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 7 },
  colours: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
  ring: { padding: 3, borderWidth: 2, borderRadius: 24 },
  swatch: { width: 34, height: 34, borderRadius: 17, borderWidth: StyleSheet.hairlineWidth },
  button: { alignSelf: 'stretch', alignItems: 'center', borderRadius: 12, paddingVertical: 14 },
  buttonText: { color: '#ffffff', fontSize: 17, fontWeight: '600' },
});
