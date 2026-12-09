import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Rect } from 'react-native-svg';
import { BALL, BRICK, FIELD, PADDLE, launch, movePaddle, newGame, over, step } from '../../core/brick';
import { registerInput } from '../../core/nav';
import { settingsStore, updateSettings } from '../../core/settings';
import { useThemedStyles, type Palette } from './theme';
import { useClear } from './glass';

const ROW_COLOURS = ['#c8323b', '#e8791a', '#d8b023', '#4f9a34', '#2d7fe0'];
/** Field units the paddle moves per wheel notch, and per press of the left or right button. */
const NOTCH = 5;

/** The classic iPod game. Wheel moves the paddle, centre launches and pauses, MENU leaves. Music plays on. */
export function BrickView({ active }: { active: boolean }) {
  const { styles, palette } = useThemedStyles(makeStyles);
  const clear = useClear();
  const [game, setGame] = useState(newGame);
  const [paused, setPaused] = useState(false);
  const best = settingsStore.use((s) => s.brickBest);
  const state = useRef({ game, paused });
  useEffect(() => { state.current = { game, paused }; });

  useEffect(() => {
    if (!active) return;
    const move = (d: number) => { if (!state.current.paused) setGame((g) => movePaddle(g, d * NOTCH)); };
    registerInput({
      scroll: (d) => move(Math.sign(d) * Math.min(Math.abs(d), 4)),
      adjust: (dir) => { move(dir); return true; },
      select: () => {
        const { game: g, paused: p } = state.current;
        if (over(g)) setGame(newGame());
        else if (g.held) setGame(launch(g));
        else setPaused(!p);
      },
    });
    return () => registerInput(null);
  }, [active]);

  const running = active && !paused && !game.held && !over(game);
  useEffect(() => {
    if (!running) return;
    let last = Date.now();
    let frame = requestAnimationFrame(function tick() {
      const now = Date.now();
      // Capped, so a stall doesn't fling the ball through things.
      const dt = Math.min(0.03, (now - last) / 1000);
      last = now;
      setGame((g) => step(g, dt));
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [running]);

  useEffect(() => {
    if (over(game) && game.score > best) updateSettings({ brickBest: game.score });
  }, [game, best]);

  const note = over(game) ? 'Game over. Press centre' : paused ? 'Paused' : game.held ? 'Press centre to launch' : ' ';
  return (
    <View style={[styles.container, clear]}>
      <Text style={styles.line}>Score {game.score}   Lives {game.lives}   Best {Math.max(best, game.score)}</Text>
      <Svg style={styles.field} viewBox={`0 0 ${FIELD.w} ${FIELD.h}`}>
        {game.bricks.map((b) => (
          <Rect key={`${b.x}-${b.y}`} x={b.x + 0.3} y={b.y + 0.3} width={BRICK.w - 0.6} height={BRICK.h - 0.6}
            fill={ROW_COLOURS[Math.round((b.y - BRICK.top) / BRICK.h) % ROW_COLOURS.length]} />
        ))}
        <Rect x={game.paddle - PADDLE.w / 2} y={PADDLE.y} width={PADDLE.w} height={PADDLE.h} rx={1} fill={palette.strong} />
        <Circle cx={game.ball.x} cy={game.ball.y} r={BALL} fill={palette.strong} />
      </Svg>
      <Text style={styles.line}>{note}</Text>
    </View>
  );
}

const makeStyles = (p: Palette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.bg, alignItems: 'stretch', paddingVertical: 4 },
  field: { flex: 1 },
  line: { textAlign: 'center', fontSize: 12, fontWeight: '700', color: p.muted },
});
