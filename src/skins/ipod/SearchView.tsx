import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import { MenuView } from './MenuView';
import type { Page } from '../../core/nav';
import { useThemedStyles, type Palette } from './theme';

type SearchPage = Extract<Page, { kind: 'search' }>;

/** Wait this long after the last keystroke before asking the server. */
const DEBOUNCE_MS = 350;
const MIN_CHARS = 2;

/**
 * A text box (opens the on-screen keyboard) with the matching artists, albums and songs below it.
 * Results are a normal list: tap a row, or press Search on the keyboard to hide it and use the wheel.
 */
export function SearchView({ page, active }: { page: SearchPage; active: boolean }) {
  const { styles, palette } = useThemedStyles(makeStyles);
  const [query, setQuery] = useState('');
  const [term, setTerm] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setTerm(query.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  // One list page per search term. Built once per term: a new page object would reload the list.
  const results = useMemo(() => (term.length >= MIN_CHARS ? page.results(term) : null), [page, term]);

  return (
    <View style={styles.container}>
      <View style={styles.inputRow}>
        <Ionicons name="search" size={16} color={palette.inputIcon} />
        <TextInput
          style={styles.input}
          value={query}
          onChangeText={setQuery}
          placeholder="Search"
          placeholderTextColor={palette.inputPlaceholder}
          keyboardAppearance={palette.dark ? 'dark' : 'light'}
          autoFocus
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          // Search on the keyboard hides it, so the wheel can be used on the results.
          onSubmitEditing={() => Keyboard.dismiss()}
          clearButtonMode="while-editing"
        />
      </View>
      <View style={styles.results}>
        {results ? (
          <MenuView key={results.id} page={results} active={active} />
        ) : (
          <View style={styles.hint}>
            <Text style={styles.hintText}>
              {query.trim().length === 0 ? 'Type to search your library' : `Type at least ${MIN_CHARS} characters`}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

const makeStyles = (p: Palette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.bg },
  inputRow: {
    height: 32, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8,
    backgroundColor: p.inputBg, borderBottomWidth: 2, borderBottomColor: p.actionLine,
  },
  input: { flex: 1, fontSize: 16, fontWeight: '600', color: p.text, paddingVertical: 0 },
  results: { flex: 1 },
  hint: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 12 },
  hintText: { color: p.muted, textAlign: 'center' },
});
