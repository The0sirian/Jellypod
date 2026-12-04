import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { registerInput } from '../../core/nav';
import { settingsStore, updateSettings } from '../../core/settings';
import { GRID, advance, newSnake, turn } from '../../core/snake';
import { useThemedStyles, type Palette } from './theme';

const TICK_MS = 190;

/** Wheel (or the left and right buttons) turns, centre starts and pauses, MENU leaves. Music plays on. */
export function SnakeView({ active }: { active: boolean }) {
  const { styles, palette } = useThemedStyles(makeStyles);
  const [game, setGame] = useState(() => newSnake());
  const [paused, setPaused] = useState(true);
  const best = settingsStore.use((s) => s.snakeBest);
  const over = useRef(false);
  useEffect(() => { over.current = game.over; });

  useEffect(() => {
    if (!active) return;
    const steer = (dir: 1 | -1) => setGame((g) => turn(g, dir));
    registerInput({
      scroll: (d) => steer(d > 0 ? 1 : -1),
      adjust: (dir) => { steer(dir); return true; },
      select: () => {
        if (over.current) { setGame(newSnake()); setPaused(false); } else setPaused((p) => !p);
      },
    });
    return () => registerInput(null);
  }, [active]);

  const running = active && !paused && !game.over;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setGame((g) => advance(g)), TICK_MS);
    return () => clearInterval(timer);
  }, [running]);

  useEffect(() => {
    if (game.over && game.score > best) updateSettings({ snakeBest: game.score });
  }, [game, best]);

  return (
    <View style={styles.container}>
      <Text style={styles.line}>Score {game.score}   Best {Math.max(best, game.score)}</Text>
      <Svg style={styles.field} viewBox={`-0.2 -0.2 ${GRID.w + 0.4} ${GRID.h + 0.4}`}>
        <Rect x={-0.1} y={-0.1} width={GRID.w + 0.2} height={GRID.h + 0.2} fill="none" stroke={palette.muted} strokeWidth={0.15} />
        {game.body.map((c, i) => <Rect key={i} x={c.x + 0.05} y={c.y + 0.05} width={0.9} height={0.9} rx={0.2} fill={palette.strong} />)}
        <Rect x={game.food.x + 0.15} y={game.food.y + 0.15} width={0.7} height={0.7} rx={0.35} fill={palette.bad} />
      </Svg>
      <Text style={styles.line}>{game.over ? 'Game over. Press centre' : paused ? 'Press centre to play' : ' '}</Text>
    </View>
  );
}

const makeStyles = (p: Palette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.bg, alignItems: 'stretch', paddingVertical: 4 },
  field: { flex: 1 },
  line: { textAlign: 'center', fontSize: 12, fontWeight: '700', color: p.muted },
});
