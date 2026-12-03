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
      // The reset is ignored unless it is given a complete state, hence the copy of the current one.
      const state = root?.getState();
      if (state) root?.reset({ ...state, index: 0, routes: [{ name: 'index' }] } as typeof state);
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
