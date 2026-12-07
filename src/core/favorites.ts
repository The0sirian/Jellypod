import { setFavorite } from '../api/favorites';
import { getCurrent } from '../auth/SessionContext';
import { createStore } from '../lib/store';
import { dropMark, markCached, pendingEdits, saveEdit } from '../sync/edits';
import { networkStore } from '../sync/sync';

/**
 * Favourite changes made in the app. They are layered over what the lists were loaded with, so a heart
 * shows up (or goes away) at once without reloading the list.
 */
export const favoriteStore = createStore<{ overrides: Record<string, boolean> }>({ overrides: {} });

/** Whether an item is a favourite: the change made in the app if there is one, otherwise what the server said. */
export const effectiveFavorite = (id: string, base?: boolean): boolean => favoriteStore.get().overrides[id] ?? base ?? false;

const setOverride = (id: string, value: boolean) =>
  favoriteStore.set((s) => ({ overrides: { ...s.overrides, [id]: value } }));

/** Marks still waiting to be sent, shown again after a restart. */
export async function loadPendingFavorites() {
  for (const e of await pendingEdits()) if (e.kind === 'favorite') setOverride(e.id, e.on);
}

/** Shown at once. Without the server it is kept and sent later. */
export async function toggleFavorite(id: string, base?: boolean) {
  const { api, session } = getCurrent();
  if (!api || !session) return;
  const next = !effectiveFavorite(id, base);
  setOverride(id, next);
  await markCached('favorite', id, next);
  if (networkStore.get().online) {
    try {
      await setFavorite(api, session.userId, id, next);
      return dropMark('favorite', id);
    } catch (e) {
      console.warn('[favorite] kept for later:', e instanceof Error ? e.message : e);
    }
  }
  await saveEdit({ kind: 'favorite', id, on: next });
}
