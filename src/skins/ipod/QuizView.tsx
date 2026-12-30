import { Image } from 'expo-image';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getAlbumTracks, getPlaylistTracks, getSongs } from '../../api/library';
import type { Track } from '../../api/types';
import { authHeaders, imageUrl, streamUrl } from '../../api/urls';
import { getCurrent } from '../../auth/SessionContext';
import { getCachedAlbums, getCachedPlaylists, getCachedTracks, readAlbumImage } from '../../db/database';
import { downloadStore, imageFileUri, localTrackUri } from '../../downloads/manager';
import { enterExclusiveSession } from '../../player/audioSession';
import { pauseMain } from '../../player/player';
import { networkStore } from '../../sync/sync';
import { pop, registerInput } from '../../core/nav';
import { withoutIgnored } from '../../core/skipIgnored';
import { decadeYears, bestKey, type QuizFilter } from '../../core/quizFilter';
import { settingsStore, updateSettings } from '../../core/settings';
import { useThemedStyles, type Palette } from './theme';
import { useClear } from './glass';

/** Questions per game, answers per question, and the time to answer (a faster answer scores more). */
const ROUNDS = 10;
const OPTIONS = 4;
const TIME_MS = 10_000;
/** How long the right answer stays on screen before the next question. */
const RESULT_MS = 1600;
/** Shorter songs are skipped: the clip needs room to start somewhere in the middle. */
const MIN_SONG_S = 40;
/** Songs fetched to pick questions and wrong answers from. */
const POOL_SIZE = 150;
const MAX_POINTS = 100;

interface Question {
  correct: Track;
  /** The correct answer and wrong ones, in random order. */
  options: Answer[];
}

interface Answer { id: string; title: string; detail: string; right: boolean }

const PROMPT: Partial<Record<QuizFilter['kind'], string>> = { cover: 'Which album is this?', year: 'What year is this from?' };

type Phase = 'loading' | 'error' | 'playing' | 'result' | 'done';

function shuffle<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** The downloaded songs of a theme. Artist and genre ids are their names here (see the offline quiz pages). */
async function offlinePool(filter: QuizFilter): Promise<Track[]> {
  const [tracks, albums, playlists] = await Promise.all([getCachedTracks(), getCachedAlbums(), getCachedPlaylists()]);
  const done = tracks.filter((t) => downloadStore.get().rows[t.id]?.status === 'done');
  const byAlbum = new Map(albums.map((a) => [a.id, a]));
  const albumOf = (t: Track) => (t.albumId ? byAlbum.get(t.albumId) : undefined);
  switch (filter.kind) {
    case 'favorites': return done.filter((t) => t.favorite);
    case 'artist': return done.filter((t) => (albumOf(t)?.artist ?? t.artist) === filter.name);
    case 'album': return done.filter((t) => t.albumId === filter.id);
    case 'genre': return done.filter((t) => (albumOf(t)?.genres?.length ? albumOf(t)?.genres : t.genres)?.includes(filter.name));
    case 'playlist': {
      const ids = new Set(playlists.find((p) => p.id === filter.id)?.trackIds ?? []);
      return done.filter((t) => ids.has(t.id));
    }
    case 'decade': {
      const years = new Set(decadeYears(filter.start));
      return done.filter((t) => years.has(albumOf(t)?.year ?? 0));
    }
    // The Cover Quiz can only ask about covers that are on the phone.
    case 'cover': return done.filter((t) => t.albumId && readAlbumImage(t.albumId));
    default: return done;
  }
}

/**
 * Songs to quiz on, for a theme: a random selection from the server (an artist, a genre, a playlist, a decade,
 * favourites, or everything), or the same from the downloaded songs when offline.
 */
async function loadPool(filter: QuizFilter): Promise<Track[]> {
  const { api, session } = getCurrent();
  let songs: Track[];
  if (api && session && networkStore.get().online) {
    const random = { random: true, limit: POOL_SIZE };
    switch (filter.kind) {
      case 'favorites': songs = await getSongs(api, session.userId, { ...random, favorite: true }); break;
      case 'artist': songs = await getSongs(api, session.userId, { ...random, artistId: filter.id }); break;
      case 'album': songs = await getAlbumTracks(api, session.userId, filter.id); break;
      case 'genre': songs = await getSongs(api, session.userId, { ...random, genreId: filter.id }); break;
      case 'decade': songs = await getSongs(api, session.userId, { ...random, years: decadeYears(filter.start) }); break;
      case 'playlist': songs = await getPlaylistTracks(api, session.userId, filter.id); break;
      default: songs = await getSongs(api, session.userId, random);
    }
  } else {
    songs = await offlinePool(filter);
  }
  return withoutIgnored(songs.filter((t) => t.duration >= MIN_SONG_S));
}
/** The kept cover when offline. */
function coverOf(t: Track): string {
  const file = !networkStore.get().online && t.albumId ? readAlbumImage(t.albumId) : null;
  return file ? imageFileUri(file) : imageUrl(getCurrent().session!, t.imageItemId!);
}

/** Years near the right one, so the wrong answers are believable. */
function yearOptions(year: number): Answer[] {
  const near = shuffle([-8, -6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6, 8])
    .map((d) => year + d).filter((y) => y <= new Date().getFullYear()).slice(0, OPTIONS - 1);
  return [year, ...near].sort((a, b) => a - b).map((y) => ({ id: String(y), title: String(y), detail: '', right: y === year }));
}

function buildQuestions(all: Track[], kind: QuizFilter['kind']): Question[] {
  if (kind === 'year') {
    return shuffle(all.filter((t) => t.year)).slice(0, ROUNDS).map((correct) => ({ correct, options: yearOptions(correct.year!) }));
  }
  const covers = kind === 'cover';
  const pool = covers ? shuffle(all).filter((t) => t.albumId && t.albumName && t.imageItemId) : all;
  // One song per title, so two copies of the same song can't be both the answer and a wrong answer.
  const seen = new Set<string>();
  const unique = pool.filter((t) => {
    const key = (covers ? t.albumName! : t.name).toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (unique.length < OPTIONS) return [];
  return shuffle(unique).slice(0, ROUNDS).map((correct) => {
    const wrong = shuffle(unique.filter((t) => t.id !== correct.id)).slice(0, OPTIONS - 1);
    const options = shuffle([correct, ...wrong]).map((t) => ({
      id: t.id, title: covers ? t.albumName! : t.name, detail: t.artist, right: t.id === correct.id,
    }));
    return { correct, options };
  });
}

/** Every clip player that has been started and not yet stopped. */
const clips = new Set<AudioPlayer>();

/** Stops and releases all clips. Pausing first matters: releasing a player alone did not reliably silence it. */
function stopAllClips() {
  for (const player of clips) {
    try { player.pause(); } catch { /* already gone */ }
    try { player.remove(); } catch { /* already gone */ }
  }
  clips.clear();
}

/** Plays a clip from somewhere in the song's first two thirds, on its own player (the main queue is untouched). */
function startClip(track: Track): AudioPlayer | null {
  const fromStart = settingsStore.get().quizClip === 'start';
  // Never two clips at once: whatever is still playing from before is stopped first.
  stopAllClips();
  const local = localTrackUri(track.id);
  const { session } = getCurrent();
  if (!local && !session) return null;
  // Through the shared helper: setting the mode here switched background playback off for the music afterwards.
  enterExclusiveSession();
  const player = createAudioPlayer(null, { updateInterval: 500 });
  clips.add(player);
  player.replace(local ? { uri: local } : { uri: streamUrl(session!, track.id), headers: authHeaders(session!) });
  const latestStart = Math.max(0, track.duration - TIME_MS / 1000 - 2);
  if (!fromStart) void player.seekTo(Math.min(latestStart, track.duration * (0.1 + Math.random() * 0.5))).catch(() => {});
  player.play();
  return player;
}

/** The game. Restarting is a new instance, so every game starts from a clean state. */
export function QuizView({ active, filter }: { active: boolean; filter: QuizFilter }) {
  const [attempt, setAttempt] = useState(0);
  const restart = useCallback(() => setAttempt((a) => a + 1), []);
  return <QuizGame key={attempt} active={active} filter={filter} onRestart={restart} onQuit={pop} />;
}

function QuizGame({ active, filter, onRestart, onQuit }: { active: boolean; filter: QuizFilter; onRestart: () => void; onQuit: () => void }) {
  const { styles, palette } = useThemedStyles(makeStyles);
  const clear = useClear();
  const [phase, setPhase] = useState<Phase>('loading');
  const [message, setMessage] = useState('');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [round, setRound] = useState(0);
  const [score, setScore] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [lastPoints, setLastPoints] = useState(0);
  const [selected, setSelected] = useState(0);
  const [remaining, setRemaining] = useState(TIME_MS);
  // MENU pauses the game and asks whether to quit: the clip stops and the timer stands still until you answer.
  const [confirming, setConfirming] = useState(false);
  const [confirmSel, setConfirmSel] = useState(0);
  // The best score is kept per theme.
  const clip = settingsStore.use((s) => s.quizClip);
  const themeKey = bestKey(filter, clip);
  const best = settingsStore.use((s) => s.quizBests[themeKey] ?? 0);

  // Latest values for the wheel and the timer, updated after each render (not during it).
  const latest = useRef({ phase, selected, round, remaining, confirming, confirmSel });
  useLayoutEffect(() => { latest.current = { phase, selected, round, remaining, confirming, confirmSel }; });

  /** Back to the game: the question starts again with a full timer. */
  const resume = useCallback(() => {
    latest.current.remaining = TIME_MS;
    setRemaining(TIME_MS);
    setConfirming(false);
  }, []);

  // Load songs and build the questions. The music that was playing is paused first.
  useEffect(() => {
    let alive = true;
    if (filter.kind !== 'cover') pauseMain();
    loadPool(filter)
      .then((pool) => {
        if (!alive) return;
        const built = buildQuestions(pool, filter.kind);
        if (!built.length) {
          setMessage(networkStore.get().online ? 'Not enough songs for a quiz' : 'Not enough downloaded songs for this quiz');
          setPhase('error');
          return;
        }
        setQuestions(built);
        setPhase('playing');
      })
      .catch((e) => {
        if (!alive) return;
        setMessage(String(e?.message ?? e));
        setPhase('error');
      });
    return () => { alive = false; };
  }, [filter]);

  /** Ends the question: `index` is the picked answer, or null when time ran out. */
  const finishRound = useCallback((index: number | null) => {
    const { phase: current, round: r, remaining: left } = latest.current;
    if (current !== 'playing') return;
    const question = questions[r];
    const correctIndex = question.options.findIndex((o) => o.right);
    const right = index === correctIndex;
    const points = right ? Math.round((left / TIME_MS) * MAX_POINTS) : 0;
    latest.current = { ...latest.current, phase: 'result' };
    setPicked(index);
    setLastPoints(points);
    setScore((s) => s + points);
    setCorrectCount((c) => c + (right ? 1 : 0));
    setPhase('result');
  }, [questions]);

  // The question: play the clip and count down. Leaving this phase stops both.
  useEffect(() => {
    if (phase !== 'playing' || confirming) return;
    // The Cover Quiz is all looking, no clip.
    if (filter.kind !== 'cover') startClip(questions[round].correct);
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const left = Math.max(0, TIME_MS - (Date.now() - startedAt));
      latest.current.remaining = left;
      setRemaining(left);
      if (left <= 0) finishRound(null);
    }, 100);
    return () => { clearInterval(timer); stopAllClips(); };
  }, [phase, round, questions, finishRound, confirming, filter.kind]);

  // Leaving the quiz (or restarting it) silences any clip that is still playing.
  useEffect(() => stopAllClips, []);

  // After showing the answer: the next question, or the end.
  useEffect(() => {
    if (phase !== 'result' || confirming) return;
    const timer = setTimeout(() => {
      if (round + 1 < questions.length) {
        latest.current.remaining = TIME_MS;
        setRemaining(TIME_MS);
        setPicked(null);
        setSelected(0);
        setRound(round + 1);
        setPhase('playing');
      } else {
        setPhase('done');
      }
    }, RESULT_MS);
    return () => clearTimeout(timer);
  }, [phase, round, questions.length, confirming]);

  // Remember the best score.
  useEffect(() => {
    if (phase === 'done' && score > (settingsStore.get().quizBests[themeKey] ?? 0)) {
      updateSettings({ quizBests: { ...settingsStore.get().quizBests, [themeKey]: score } });
    }
  }, [phase, score, themeKey]);

  // Wheel: move between the answers. Centre button: answer (or play again at the end).
  useEffect(() => {
    if (!active) return;
    registerInput({
      scroll: (d) => {
        const { phase: p, selected: s, confirming: asking, confirmSel: choice } = latest.current;
        if (asking) setConfirmSel(Math.max(0, Math.min(1, choice + Math.sign(d))));
        else if (p === 'playing') setSelected(Math.max(0, Math.min(OPTIONS - 1, s + Math.sign(d))));
      },
      select: () => {
        const { phase: p, selected: s, confirming: asking, confirmSel: choice } = latest.current;
        if (asking) { if (choice === 0) resume(); else onQuit(); }
        else if (p === 'playing') finishRound(s);
        else if (p === 'done') onRestart();
      },
      // MENU, holding MENU and the swipe from the left edge all land here: never leave in the middle of a game without asking.
      back: () => {
        const { phase: p, confirming: asking } = latest.current;
        if (asking) { resume(); return true; }
        if (p === 'playing' || p === 'result') { setConfirmSel(0); setConfirming(true); return true; }
        return false;
      },
    });
    return () => registerInput(null);
  }, [active, finishRound, onRestart, onQuit, resume]);

  if (phase === 'loading') return <View style={[styles.center, clear]}><Text style={styles.line}>Getting songs…</Text></View>;
  if (phase === 'error') return <View style={[styles.center, clear]}><Text style={styles.line}>{message}</Text></View>;

  if (phase === 'done') {
    const record = score > 0 && score >= best;
    return (
      <View style={[styles.center, clear]}>
        <Text style={styles.bigTitle}>Quiz finished</Text>
        <Text style={styles.bigScore}>{score}</Text>
        <Text style={styles.line}>{correctCount} of {questions.length} right</Text>
        <Text style={styles.line}>{record ? 'New best score!' : `Best score: ${best}`}</Text>
        <Pressable onPress={onRestart} style={styles.again}>
          <Text style={styles.againText}>Press the centre button to play again</Text>
        </Pressable>
      </View>
    );
  }

  const question = questions[round];
  const answering = phase === 'playing';
  const fraction = remaining / TIME_MS;

  return (
    <View style={[styles.container, clear]}>
      <View style={styles.status}>
        <Text style={styles.statusText}>Question {round + 1} of {questions.length}</Text>
        <Text style={styles.statusText}>
          Score {score}{phase === 'result' && lastPoints > 0 ? `  +${lastPoints}` : ''}
        </Text>
      </View>
      <View style={styles.timerTrack}>
        <View style={[styles.timerFill, { width: `${fraction * 100}%`, backgroundColor: fraction < 0.3 ? palette.bad : palette.fill[0] }]} />
      </View>
      <Text style={styles.prompt}>{answering ? PROMPT[filter.kind] ?? 'Which song is playing?' : picked === null ? 'Time is up!' : ' '}</Text>
      {filter.kind === 'cover' && getCurrent().session ? (
        <Image source={{ uri: coverOf(question.correct) }} style={styles.cover} contentFit="contain"
          // Blurred while you guess, sharp with the answer.
          blurRadius={answering ? 18 : 0} />
      ) : null}
      <View style={styles.options}>
        {question.options.map((answer, i) => {
          const isCorrect = answer.right;
          const hi = answering && i === selected;
          // After answering: the right song turns green, a wrong pick turns red.
          const background = !answering ? (isCorrect ? palette.good : picked === i ? palette.bad : undefined) : undefined;
          const light = hi || !!background;
          return (
            <Pressable
              key={answer.id}
              style={[styles.option, background ? { backgroundColor: background } : null]}
              onPress={() => { if (answering) { setSelected(i); finishRound(i); } }}
            >
              {hi ? <LinearGradient colors={palette.highlight} style={StyleSheet.absoluteFill} /> : null}
              <Text numberOfLines={1} style={[styles.optionTitle, light && styles.light]}>{answer.title}</Text>
              {answer.detail && filter.kind !== 'cover' ? <Text numberOfLines={1} style={[styles.optionArtist, light && styles.light]}>{answer.detail}</Text> : null}
            </Pressable>
          );
        })}
      </View>
      {confirming ? (
        <View style={styles.confirmBackdrop}>
          <View style={styles.confirmPanel}>
            <Text style={styles.confirmTitle}>Quit the game?</Text>
            {['Keep Playing', 'Quit Game'].map((label, i) => (
              <Pressable key={label} style={styles.confirmRow} onPress={() => { setConfirmSel(i); if (i === 0) resume(); else onQuit(); }}>
                {i === confirmSel ? <LinearGradient colors={palette.highlight} style={StyleSheet.absoluteFill} /> : null}
                <Text style={[styles.confirmLabel, i === confirmSel && styles.light]}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (p: Palette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.bg },
  center: { flex: 1, backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center', padding: 14, gap: 6 },
  status: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 8, paddingTop: 6 },
  statusText: { fontSize: 13, fontWeight: '700', color: p.titleText },
  timerTrack: { height: 8, marginHorizontal: 8, marginTop: 4, backgroundColor: p.scrollTrack, borderWidth: StyleSheet.hairlineWidth, borderColor: p.faint },
  timerFill: { height: '100%' },
  prompt: { fontSize: 14, fontWeight: '700', color: p.text, paddingHorizontal: 8, paddingTop: 4, paddingBottom: 2 },
  options: { flex: 1 },
  cover: { flex: 1.1 },
  option: { flex: 1, justifyContent: 'center', paddingHorizontal: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.separator },
  optionTitle: { fontSize: 16, fontWeight: '700', color: p.text },
  optionArtist: { fontSize: 13, fontWeight: '500', color: p.subtitle },
  light: { color: '#fff' },
  bigTitle: { fontSize: 20, fontWeight: '800', color: p.text },
  bigScore: { fontSize: 44, fontWeight: '800', color: p.fill[0] },
  line: { fontSize: 15, fontWeight: '600', color: p.titleText, textAlign: 'center' },
  confirmBackdrop: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  confirmPanel: { width: '78%', backgroundColor: p.bg, borderWidth: 1, borderColor: p.panelBorder },
  confirmTitle: { fontSize: 15, fontWeight: '700', color: p.titleText, textAlign: 'center', paddingVertical: 8 },
  confirmRow: { height: 32, justifyContent: 'center', paddingHorizontal: 12 },
  confirmLabel: { fontSize: 16, fontWeight: '700', color: p.text },
  again: { marginTop: 8 },
  againText: { fontSize: 13, fontWeight: '600', color: p.muted, textAlign: 'center' },
});