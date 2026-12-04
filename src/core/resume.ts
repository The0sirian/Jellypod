import { getKv, setKv } from '../db/database';
import { createStore } from '../lib/store';
import type { Track } from '../api/types';

/** Where each album was left: kept on the phone. */
export interface Spot { trackId: string; position: number }
export const resumeStore = createStore<{ spots: Record<string, Spot> }>({ spots: {} });

let loading: Promise<void> | null = null;
export const loadResume = () => (loading ??= getKv<Record<string, Spot>>('resume')
  .then((spots) => { if (spots) resumeStore.set({ spots }); })
  .catch(() => {}));

/** The album being played in order, or null (shuffled, mixed, or a single song). */
export function albumInOrder(queue: Track[], shuffle: boolean): string | null {
  const id = queue[0]?.albumId;
  return !shuffle && id && queue.length > 1 && queue.every((t) => t.albumId === id) ? id : null;
}

function save(spots: Record<string, Spot>) {
  resumeStore.set({ spots });
  void setKv('resume', spots).catch(() => {});
}

export function noteSpot(queue: Track[], shuffle: boolean, trackId: string, position: number) {
  const albumId = albumInOrder(queue, shuffle);
  if (!albumId) return;
  // The very beginning isn't a place to come back to, and mustn't wipe one just by pressing Play Album.
  if (queue[0].id === trackId && position < 30) return;
  void loadResume().then(() => save({ ...resumeStore.get().spots, [albumId]: { trackId, position } }));
}

/** The album played to its end: nothing left to resume. */
export function clearSpot(albumId: string) {
  void loadResume().then(() => {
    const { [albumId]: _gone, ...rest } = resumeStore.get().spots;
    save(rest);
  });
}
