import { List, Row, Section } from '../../src/appSettings/List';
import { settingsStore, updateSettings } from '../../src/core/settings';
import { appIconNames, setAppIcon } from '../../src/player/nativeGapless';

export default function AppIcon() {
  const chosen = settingsStore.use((s) => s.appIcon ?? null);
  return (
    <List>
      <Section>
        {[null, ...appIconNames()].map((name) => (
          <Row key={name ?? 'default'} label={name ?? 'Default'} checked={chosen === name}
            // iOS shows its own short message when the icon changes.
            onPress={() => {
              setAppIcon(name).then(() => updateSettings({ appIcon: name }))
                .catch((e) => console.warn('[icon]', e instanceof Error ? e.message : e));
            }} />
        ))}
      </Section>
    </List>
  );
}
