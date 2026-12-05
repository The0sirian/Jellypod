import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

/** Everything is placed on a 1024 x 600 drawing and scaled to the width, so the cassette never stretches. */
export const CASSETTE = { w: 1024, h: 600 };
const REELS = [307, 716];
const REEL_Y = 273;
const TURN_MS = 2600;

/** The same wear every time: a simple repeatable random. */
const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function wear() {
  const next = random(7);
  const flecks = Array.from({ length: 170 }, () => {
    // Most of the wear sits near the edges of the paper.
    const edge = next() < 0.6;
    const x = 90 + next() * 844;
    const y = edge ? (next() < 0.5 ? 70 + next() * 40 : 372 + next() * 42) : 165 + next() * 220;
    return { x, y, r: 1 + next() * (edge ? 6 : 3), o: 0.12 + next() * 0.35 };
  });
  const jag = (x1: number, y1: number, x2: number, y2: number, n: number) =>
    Array.from({ length: n }, (_, i) => {
      const t = i / n;
      return `L${(x1 + (x2 - x1) * t + next() * 7 - 3.5).toFixed(1)} ${(y1 + (y2 - y1) * t + next() * 7 - 3.5).toFixed(1)}`;
    }).join('');
  const edge = `M84 66${jag(84, 66, 940, 66, 60)}${jag(940, 66, 940, 420, 28)}${jag(940, 420, 84, 420, 60)}${jag(84, 420, 84, 66, 28)}Z`;
  return { flecks, edge };
}
const WEAR = wear();

function Screw({ x, y }: { x: number; y: number }) {
  return (
    <G>
      <Circle cx={x} cy={y} r={21} fill="#0e0e10" />
      <Circle cx={x} cy={y} r={16} fill="url(#screw)" />
      <Path d={`M${x - 8} ${y - 8}l16 16M${x + 8} ${y - 8}l-16 16`} stroke="#0e0e10" strokeWidth={6} strokeLinecap="round" />
    </G>
  );
}

function Reel({ x, k, turn }: { x: number; k: number; turn: Animated.Value }) {
  const size = 144 * k;
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <Animated.View style={{ position: 'absolute', left: x * k - size / 2, top: REEL_Y * k - size / 2, transform: [{ rotate }] }}>
      <Svg width={size} height={size} viewBox="-72 -72 144 144">
        <Circle r={68} fill="#0d0d0f" stroke="#3a393f" strokeWidth={3} />
        <Circle r={54} fill="#1d1c21" stroke="#050506" strokeWidth={4} />
        <Circle r={38} fill="#08080a" />
        {[0, 60, 120, 180, 240, 300].map((a) => <Rect key={a} x={-7} y={-40} width={14} height={17} rx={3} fill="#35343a" transform={`rotate(${a})`} />)}
        <Circle r={17} fill="#222126" stroke="#8b8b91" strokeWidth={4} />
        <Circle r={6} fill="#c9c9ce" />
      </Svg>
    </Animated.View>
  );
}

interface Props {
  width: number;
  art?: string;
  title?: string;
  line?: string;
  playing: boolean;
  /** How far the song is (0..1): the tape winds from the left spool onto the right one. */
  progress: number;
}

export function Cassette({ width, art, title, line, playing, progress }: Props) {
  const k = width / CASSETTE.w;
  const [turn] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!playing) return;
    let alive = true;
    // Carries on from where it stopped.
    const spin = (from: number) => {
      turn.setValue(from);
      Animated.timing(turn, { toValue: 1, duration: TURN_MS * (1 - from), easing: Easing.linear, useNativeDriver: true })
        .start(({ finished }) => { if (finished && alive) spin(0); });
    };
    turn.stopAnimation((at) => spin(at % 1));
    return () => { alive = false; turn.stopAnimation(); };
  }, [playing, turn]);

  const full = { width, height: CASSETTE.h * k };
  const view = `0 0 ${CASSETTE.w} ${CASSETTE.h}`;
  const spool = (share: number) => 55 + 90 * share;
  return (
    <View style={full}>
      {/* The shell, under the paper. */}
      <Svg width={full.width} height={full.height} viewBox={view}>
        <Defs>
          <LinearGradient id="shell" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#3d3c43" />
            <Stop offset="0.08" stopColor="#302f35" />
            <Stop offset="1" stopColor="#222126" />
          </LinearGradient>
        </Defs>
        <Rect x={18} y={398} width={20} height={130} rx={5} fill="#232227" />
        <Rect x={986} y={398} width={20} height={130} rx={5} fill="#232227" />
        <Rect x={30} y={12} width={965} height={580} rx={28} fill="url(#shell)" stroke="#5c5b63" strokeWidth={3} />
        <Rect x={68} y={48} width={890} height={386} rx={26} fill="#1b1a1f" stroke="#08080a" strokeWidth={4} />
        <Rect x={84} y={66} width={856} height={354} fill="#8d5a68" />
      </Svg>
      {art ? <Image source={{ uri: art }} style={{ position: 'absolute', left: 84 * k, top: 66 * k, width: 856 * k, height: 354 * k }} contentFit="cover" cachePolicy="disk" /> : null}
      <Svg width={full.width} height={full.height} viewBox={view} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="screw" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#6b6a72" />
            <Stop offset="1" stopColor="#232227" />
          </LinearGradient>
          <LinearGradient id="plate" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#35343a" />
            <Stop offset="1" stopColor="#232227" />
          </LinearGradient>
          <LinearGradient id="glass" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#fff" stopOpacity="0.2" />
            <Stop offset="0.45" stopColor="#fff" stopOpacity="0" />
          </LinearGradient>
          <ClipPath id="window"><Rect x={392} y={211} width={240} height={126} rx={18} /></ClipPath>
        </Defs>
        {/* Worn paper: pale flecks, creases and a torn edge. */}
        {WEAR.flecks.map((f, i) => <Circle key={i} cx={f.x} cy={f.y} r={f.r} fill="#f4ead6" opacity={f.o} />)}
        <Path d="M330 70L430 180M335 70L400 170M560 68Q600 110 590 160" stroke="#f4ead6" strokeWidth={2} opacity={0.45} fill="none" />
        <Path d={WEAR.edge} fill="none" stroke="#eee2c8" strokeWidth={7} strokeLinejoin="round" />
        <Rect x={103} y={78} width={819} height={80} rx={5} fill="#ece3d0" opacity={0.96} stroke="#b9ad93" strokeWidth={2} />
        <Rect x={387} y={206} width={250} height={136} rx={22} fill="#141214" stroke="#0a0a0c" strokeWidth={10} />
        <G clipPath="url(#window)">
          <Circle cx={REELS[0]} cy={REEL_Y} r={spool(1 - progress)} fill="#3b2623" />
          <Circle cx={REELS[1]} cy={REEL_Y} r={spool(progress)} fill="#3b2623" />
        </G>
        <Rect x={392} y={211} width={240} height={126} rx={18} fill="url(#glass)" stroke="#4a4950" strokeWidth={2} />
        {REELS.map((x) => <Circle key={x} cx={x} cy={REEL_Y} r={72} fill="#0d0d0f" />)}
        {/* The plate along the bottom, with its holes. */}
        <Path d="M180 590L207 456Q209 452 214 452H818Q823 452 825 456L852 590Z" fill="url(#plate)" stroke="#4c4b53" strokeWidth={3} />
        {[280, 744].map((x) => <Circle key={x} cx={x} cy={561} r={19} fill="#050506" stroke="#46454c" strokeWidth={2} />)}
        {[357, 629].map((x) => <Rect key={x} x={x} y={525} width={38} height={40} rx={9} fill="#050506" stroke="#46454c" strokeWidth={2} />)}
        <Screw x={56} y={39} />
        <Screw x={968} y={39} />
        <Screw x={56} y={561} />
        <Screw x={968} y={561} />
        <Screw x={512} y={494} />
      </Svg>
      {REELS.map((x) => <Reel key={x} x={x} k={k} turn={turn} />)}
      <View style={{ position: 'absolute', left: 120 * k, top: 80 * k, width: 730 * k, height: 76 * k, justifyContent: 'center' }}>
        <Text numberOfLines={1} allowFontScaling={false} style={[styles.title, { fontSize: 34 * k }]}>{title}</Text>
        <Text numberOfLines={1} allowFontScaling={false} style={[styles.line, { fontSize: 23 * k }]}>{line}</Text>
      </View>
      <Text allowFontScaling={false} style={[styles.side, { right: 130 * k, top: 90 * k, fontSize: 44 * k }]}>A</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { color: '#232020', fontWeight: '700' },
  line: { color: '#57514a' },
  side: { position: 'absolute', color: '#c0392f', fontWeight: '800' },
});
