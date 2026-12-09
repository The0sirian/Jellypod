import { Ionicons } from '@expo/vector-icons';
import { ActionSheetIOS, Pressable } from 'react-native';
import { deviceStore, refreshSpeakers, selectDevice } from '../../core/devices';
import { maStore, speakersConfigured } from '../../core/musicAssistant';
import { ACCENT } from './theme';

/** Chooses where music plays: this iPhone or a Music Assistant speaker. Hidden until Music Assistant is set up. */
export function SpeakerButton({ color = ACCENT }: { color?: string }) {
  maStore.use((s) => s.token);
  const speaker = deviceStore.use((s) => s.speaker);
  if (!speakersConfigured()) return null;
  const choose = async () => {
    await refreshSpeakers();
    const { speakers, speaker: current } = deviceStore.get();
    const names = ['iPhone', ...speakers.map((s) => s.name)];
    const at = current ? speakers.findIndex((s) => s.player_id === current.player_id) + 1 : 0;
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Play On', options: [...names.map((n, i) => (i === at ? `✓ ${n}` : n)), 'Cancel'], cancelButtonIndex: names.length },
      (i) => { if (i < names.length) selectDevice(i === 0 ? null : speakers[i - 1]); },
    );
  };
  return (
    <Pressable onPress={() => void choose()} hitSlop={12} accessibilityLabel="Play On" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={speaker ? 'volume-medium' : 'volume-medium-outline'} size={24} color={color} />
    </Pressable>
  );
}
