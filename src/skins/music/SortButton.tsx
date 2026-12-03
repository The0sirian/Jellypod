import { Ionicons } from '@expo/vector-icons';
import { ActionSheetIOS, Pressable } from 'react-native';
import { settingsStore, updateSort } from '../../core/settings';
import { currentSort, type SortConfig } from '../../core/sorting';
import { ACCENT } from './theme';

/** The same sort choices as the iPod's lists; picking the current one turns the order around. */
export function SortButton({ config }: { config: SortConfig }) {
  const open = () => {
    const choice = currentSort(config, settingsStore.get().sorts);
    const labels = config.options.map((o) => (o.key === choice.key ? `✓ ${o.label} (${o.orders[choice.desc ? 1 : 0]})` : o.label));
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Sort By', options: [...labels, 'Cancel'], cancelButtonIndex: labels.length },
      (i) => {
        const option = config.options[i];
        if (option) updateSort(config.id, { key: option.key, desc: option.key === choice.key && !choice.desc });
      },
    );
  };
  return (
    <Pressable onPress={open} hitSlop={12} accessibilityLabel="Sort">
      <Ionicons name="filter" size={22} color={ACCENT} />
    </Pressable>
  );
}
