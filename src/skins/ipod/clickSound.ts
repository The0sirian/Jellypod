import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { enterMixingSession } from '../../player/audioSession';
import { playerStore } from '../../player/player';

/** The clicker tick (assets/ipod/click.wav, made by scripts/make-click.ps1). */
const SOURCE = require('../../../assets/ipod/click.wav');
/** A few players taking turns, so fast clicks (a quick spin of the wheel) don't cut each other off. */
const POOL_SIZE = 4;
const VOLUME = 0.7;

let pool: AudioPlayer[] | null = null;
let turn = 0;

/** Plays one click. Quiet failures: the sound is a nicety and must never get in the way. */
export function playClickSound() {
  try {
    // Nothing playing: don't interrupt other apps' music, and follow the silent switch. (While music plays,
    // the music's own session is already active and the click just plays next to it.)
    if (!playerStore.get().playing && !playerStore.get().buffering) enterMixingSession();
    if (!pool) {
      pool = Array.from({ length: POOL_SIZE }, () => {
        const player = createAudioPlayer(SOURCE);
        player.volume = VOLUME;
        return player;
      });
    }
    const player = pool[turn];
    turn = (turn + 1) % POOL_SIZE;
    void player.seekTo(0).then(() => player.play()).catch(() => {});
  } catch { /* no sound */ }
}
