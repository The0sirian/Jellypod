import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { pop, registerInput } from '../../core/nav';
import { settingsStore, updateSettings } from '../../core/settings';
import { GRID, advance, face, newSnake, turn } from '../../core/snake';
import { GameMenu } from './GameMenu';
import { useThemedStyles, type Palette } from './theme';
import { useClear } from './glass';

const TICK_MS = 190;

/**
 * MENU, play/pause and the two skip buttons are up, down, left and right; the wheel turns. Centre starts and pauses.
 * While paused or over, MENU leaves. Music plays on.
 */
export function SnakeView({ active }: { active: boolean }) {
  const { styles, palette } = useThemedStyles(makeStyles);
  const clear = useClear();
  const [game, setGame] = useState(() => newSnake());
  const [paused, setPaused] = useState(true);
  const [menu, setMenu] = useState(false);
  const best = settingsStore.use((s) => s.snakeBest);
  const live = useRef(false);
  const over = useRef(false);
  useEffect(() => { over.current = game.over; live.current = !paused && !game.over; });

  useEffect(() => {
    if (!active) return;
    /** A direction button, which only steers while the game is running. */
    const point = (heading: number) => {
      if (live.current) setGame((g) => face(g, heading));
      return live.current;
    };
    registerInput({
      scroll: (d) => setGame((g) => turn(g, d > 0 ? 1 : -1)),
      adjust: (dir) => { point(dir > 0 ? 1 : 3); return true; },
      back: () => point(0),
      playPause: () => point(2),
      pauseMenu: () => { setPaused(true); setMenu(true); },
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
    <View style={[styles.container, clear]}>
      <Text style={styles.line}>Score {game.score}   Best {Math.max(best, game.score)}</Text>
      <Svg style={styles.field} viewBox={`-0.2 -0.2 ${GRID.w + 0.4} ${GRID.h + 0.4}`}>
        <Rect x={-0.1} y={-0.1} width={GRID.w + 0.2} height={GRID.h + 0.2} fill="none" stroke={palette.muted} strokeWidth={0.15} />
        {game.body.map((c, i) => <Rect key={i} x={c.x + 0.05} y={c.y + 0.05} width={0.9} height={0.9} rx={0.2} fill={palette.strong} />)}
        <Rect x={game.food.x + 0.15} y={game.food.y + 0.15} width={0.7} height={0.7} rx={0.35} fill={palette.bad} />
      </Svg>
      <Text style={styles.line}>{game.over ? 'Game over. Press centre' : paused ? 'Centre plays, MENU leaves' : ' '}</Text>
      {menu ? (
        <GameMenu title="Paused" choices={[
          // Carrying on waits for the centre button, so there is time to get a thumb back in place.
          { label: 'Continue', run: () => setMenu(false) },
          { label: 'Close Game', run: () => { setMenu(false); pop(); } },
        ]} />
      ) : null}
    </View>
  );
}

const makeStyles = (p: Palette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.bg, alignItems: 'stretch', paddingVertical: 4 },
  field: { flex: 1 },
  line: { textAlign: 'center', fontSize: 12, fontWeight: '700', color: p.muted },
});
