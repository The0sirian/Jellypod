import { setFavorite } from '../api/favorites';
import { getCurrent } from '../auth/SessionContext';
import { createStore } from '../lib/store';

/**
 * Favourite changes made in the app. They are layered over what the lists were loaded with, so a heart
 * shows up (or goes away) at once without reloading the list.
 */
export const favoriteStore = createStore<{ overrides: Record<string, boolean> }>({ overrides: {} });

/** Whether an item is a favourite: the change made in the app if there is one, otherwise what the server said. */
export const effectiveFavorite = (id: string, base?: boolean): boolean => favoriteStore.get().overrides[id] ?? base ?? false;

const setOverride = (id: string, value: boolean) =>
  favoriteStore.set((s) => ({ overrides: { ...s.overrides, [id]: value } }));

/** Toggles the favourite on the server. Shown at once, and put back if the server can't be reached. */
export async function toggleFavorite(id: string, base?: boolean) {
  const { api, session } = getCurrent();
  if (!api || !session) return;
  const next = !effectiveFavorite(id, base);
  setOverride(id, next);
  try {
    await setFavorite(api, session.userId, id, next);
  } catch (e) {
    console.warn('[favorite] failed:', e instanceof Error ? e.message : e);
    setOverride(id, !next);
  }
}
