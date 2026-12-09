import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { registerInput } from '../../core/nav';
import { SPOTS, deal, draw, move, rank, sendHome, suit, won, type Card, type Spot, type Table } from '../../core/solitaire';
import { useThemedStyles, type Palette } from './theme';
import { useClear } from './glass';

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['♠', '♥', '♣', '♦'];

// The game is kept while the app runs, so leaving and coming back carries on.
let saved: Table | null = null;

const spotIndex = (spot: Spot) => SPOTS.findIndex((x) => x.kind === spot.kind && ('i' in x ? x.i : 0) === ('i' in spot ? spot.i : 0));

/** Wheel moves the marker, centre picks up and puts down (twice on a card sends it home), MENU leaves. */
export function SolitaireView({ active }: { active: boolean }) {
  const { styles, palette } = useThemedStyles(makeStyles);
  const clear = useClear();
  const [state, setState] = useState(() => ({ table: saved ?? deal(), at: 0, held: null as number | null }));
  const { table, at, held } = state;
  useEffect(() => { saved = table; }, [table]);

  useEffect(() => {
    if (!active) return;
    const step = (d: number) => setState((s) => ({ ...s, at: (s.at + d + SPOTS.length) % SPOTS.length }));
    registerInput({
      scroll: (d) => step(Math.sign(d)),
      adjust: (dir) => { step(dir); return true; },
      select: () => setState((s) => {
        if (won(s.table)) return { table: deal(), at: 0, held: null };
        const spot = SPOTS[s.at];
        if (spot.kind === 'stock') return { ...s, table: draw(s.table), held: null };
        if (s.held === null) return { ...s, held: s.at };
        const from = SPOTS[s.held];
        const next = s.held === s.at ? sendHome(s.table, from) : move(s.table, from, spot);
        return { ...s, table: next ?? s.table, held: null };
      }),
    });
    return () => registerInput(null);
  }, [active]);

  const mark = (spot: Spot) => {
    const i = spotIndex(spot);
    return i === held ? styles.held : i === at ? styles.at : null;
  };
  const face = (c: Card) => (
    <Text numberOfLines={1} style={[styles.card, { color: suit(c) % 2 ? '#c8323b' : '#111' }]}>{RANKS[rank(c)]}{SUITS[suit(c)]}</Text>
  );
  const pile = (spot: Spot, top: Card | undefined, empty: string) => (
    <View style={[styles.slot, top === undefined ? null : styles.faceUp, mark(spot)]}>
      {top === undefined ? <Text style={styles.empty}>{empty}</Text> : face(top)}
    </View>
  );

  return (
    <View style={[styles.container, clear]}>
      <View style={styles.row}>
        <View style={styles.cell}>
          <View style={[styles.slot, table.stock.length ? styles.back : null, mark({ kind: 'stock' })]}>
            <Text style={styles.backText}>{table.stock.length || '↻'}</Text>
          </View>
        </View>
        <View style={styles.cell}>{pile({ kind: 'waste' }, table.waste[table.waste.length - 1], '')}</View>
        <View style={styles.cell} />
        {table.homes.map((h, i) => <View key={i} style={styles.cell}>{pile({ kind: 'home', i }, h[h.length - 1], SUITS[i])}</View>)}
      </View>
      <View style={[styles.row, styles.columns]}>
        {table.columns.map((col, i) => (
          <View key={i} style={styles.cell}>
            {col.cards.map((c, n) => (
              <View key={c} style={[styles.stacked, n < col.hidden ? [styles.back, styles.hiddenCard] : styles.faceUp, n === col.cards.length - 1 ? mark({ kind: 'column', i }) : null]}>
                {n < col.hidden ? null : face(c)}
              </View>
            ))}
            {col.cards.length ? null : <View style={[styles.slot, mark({ kind: 'column', i })]} />}
          </View>
        ))}
      </View>
      {won(table) ? <Text style={[styles.note, { color: palette.strong }]}>You won! Press centre</Text> : null}
    </View>
  );
}

const makeStyles = (p: Palette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.bg, padding: 4, gap: 6, overflow: 'hidden' },
  row: { flexDirection: 'row', gap: 3 },
  columns: { flex: 1 },
  cell: { flex: 1 },
  slot: { height: 24, borderWidth: 1.5, borderColor: p.faint, borderRadius: 3, alignItems: 'center', justifyContent: 'center' },
  stacked: { height: 16, borderWidth: 1, borderColor: '#999', borderRadius: 3, alignItems: 'center', justifyContent: 'center', marginBottom: -1 },
  hiddenCard: { height: 6 },
  faceUp: { backgroundColor: '#fff' },
  back: { backgroundColor: '#3b63a8' },
  backText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  card: { fontSize: 11, fontWeight: '800' },
  empty: { color: p.muted, fontSize: 13 },
  at: { borderColor: '#ff8a00', borderWidth: 2.5 },
  held: { borderColor: '#ff8a00', borderWidth: 2.5, backgroundColor: '#ffe2b8' },
  note: { textAlign: 'center', fontSize: 14, fontWeight: '800' },
});
