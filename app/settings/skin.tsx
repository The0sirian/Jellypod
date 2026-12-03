import { useNavigation } from 'expo-router';
import { List, Row, Section } from '../../src/appSettings/List';
import { settingsStore, updateSettings } from '../../src/core/settings';
import { skins, useActiveSkin } from '../../src/skins';

export default function SkinChooser() {
  const active = useActiveSkin();
  // The navigator around App Settings, which also holds the skin's screens.
  const root = useNavigation().getParent();
  const choose = (id: string) => {
    if (id !== settingsStore.get().skin) {
      updateSettings({ skin: id });
      // Nothing of the other skin stays underneath, or a swipe would go back to it. (router.dismissAll() only
      // closes App Settings' own screens, so the whole navigator is reset.)
      root?.reset({ index: 0, routes: [{ name: 'index' }] });
    }
  };
  return (
    <List>
      <Section>
        {skins.map((s) => <Row key={s.id} label={s.name} checked={s.id === active.id} onPress={() => choose(s.id)} />)}
      </Section>
    </List>
  );
}
