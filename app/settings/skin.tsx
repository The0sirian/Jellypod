import { router } from 'expo-router';
import { List, Row, Section } from '../../src/appSettings/List';
import { settingsStore, updateSettings } from '../../src/core/settings';
import { skins, useActiveSkin } from '../../src/skins';

export default function SkinChooser() {
  const active = useActiveSkin();
  const choose = (id: string) => {
    if (id !== settingsStore.get().skin) {
      updateSettings({ skin: id });
      // Nothing of the other skin stays underneath.
      router.dismissAll();
      router.replace('/');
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
