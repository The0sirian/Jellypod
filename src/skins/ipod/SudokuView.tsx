import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { pop, registerInput } from '../../core/nav';
import { clashes, newPuzzle, solved, type Puzzle } from '../../core/sudoku';
import { GameMenu } from './GameMenu';
import { useThemedStyles, type Palette } from './theme';
import { useClear } from './glass';

// The puzzle is kept while the app runs, so leaving and coming back carries on.
let saved: Puzzle | null = null;

const fresh = () => {
  const puzzle = newPuzzle();
  return { puzzle, at: seek(puzzle.given, 80, 1), editing: false };
};

/** The next cell that can be filled in, `step` cells along (givens are passed over). */
function seek(given: number[], from: number, step: number): number {
  const dir = Math.sign(step);
  let at = (from + step + 81) % 81;
  while (given[at]) at = (at + dir + 81) % 81;
  return at;
}

/**
 * Wheel moves between the empty cells (left and right buttons jump a row). Centre picks the cell: then the wheel chooses
 * the number and centre puts it down. MENU leaves.
 */
export function SudokuView({ active }: { active: boolean }) {
  const { styles } = useThemedStyles(makeStyles);
  const clear = useClear();
  const [state, setState] = useState(() => {
    const puzzle = saved ?? newPuzzle();
    return { puzzle, at: seek(puzzle.given, 80, 1), editing: false };
  });
  const { puzzle, at, editing } = state;
  const done = solved(puzzle.grid);
  const [menu, setMenu] = useState(false);
  useEffect(() => { saved = puzzle; }, [puzzle]);

  useEffect(() => {
    if (!active) return;
    const move = (step: number) => setState((s) => {
      if (!s.editing) return { ...s, at: seek(s.puzzle.given, s.at, step) };
      const grid = [...s.puzzle.grid];
      grid[s.at] = (grid[s.at] + Math.sign(step) + 10) % 10;
      return { ...s, puzzle: { ...s.puzzle, grid } };
    });
    registerInput({
      scroll: (d) => move(Math.sign(d)),
      adjust: (dir) => { move(dir * 9); return true; },
      select: () => setState((s) => {
        return solved(s.puzzle.grid) ? fresh() : { ...s, editing: !s.editing };
      }),
      pauseMenu: () => setMenu(true),
    });
    return () => registerInput(null);
  }, [active]);

  return (
    <View style={[styles.container, clear]}>
      <View style={styles.board}>
        {Array.from({ length: 9 }, (_, r) => (
          <View key={r} style={[styles.row, r % 3 === 0 && styles.thickTop]}>
            {Array.from({ length: 9 }, (_, c) => {
              const i = r * 9 + c;
              const here = i === at && !done;
              return (
                <Pressable key={c} onPress={() => { if (!puzzle.given[i]) setState((s) => ({ ...s, at: i, editing: true })); }}
                  style={[styles.cell, c % 3 === 0 && styles.thickLeft, here && (editing ? styles.editing : styles.at)]}>
                  <Text style={[styles.number, !puzzle.given[i] && styles.mine, clashes(puzzle.grid, i) && styles.wrong, here && styles.onMarker]}>
                    {puzzle.grid[i] || ' '}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      <Text style={styles.line}>{done ? 'Solved! Press centre' : editing ? 'Turn to choose, centre to set' : 'Centre picks a cell'}</Text>
      {menu ? (
        <GameMenu title="Sudoku" choices={[
          { label: 'Continue', run: () => setMenu(false) },
          { label: 'New Puzzle', run: () => { setState(fresh()); setMenu(false); } },
          { label: 'Close Game', run: () => { setMenu(false); pop(); } },
        ]} />
      ) : null}
    </View>
  );
}

const makeStyles = (p: Palette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.bg, alignItems: 'center', padding: 4, gap: 2 },
  board: { flex: 1, aspectRatio: 1, borderRightWidth: 2, borderBottomWidth: 2, borderColor: p.strong },
  row: { flex: 1, flexDirection: 'row' },
  cell: { flex: 1, alignItems: 'center', justifyContent: 'center', borderLeftWidth: StyleSheet.hairlineWidth, borderTopWidth: StyleSheet.hairlineWidth, borderColor: p.muted },
  thickTop: { borderTopWidth: 2, borderColor: p.strong },
  thickLeft: { borderLeftWidth: 2, borderLeftColor: p.strong },
  at: { backgroundColor: '#ff8a00' },
  editing: { backgroundColor: '#2d7fe0' },
  number: { fontSize: 14, fontWeight: '800', color: p.text },
  mine: { color: '#2d7fe0', fontWeight: '600' },
  wrong: { color: p.bad },
  onMarker: { color: '#fff' },
  line: { fontSize: 11, fontWeight: '700', color: p.muted },
});
