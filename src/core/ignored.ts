import { getIgnored, setIgnored } from '../api/ignore';
import { getCurrent } from '../auth/SessionContext';
import { createStore } from '../lib/store';

/** What the server says is ignored, with changes made in the app shown at once. */
export const ignoredStore = createStore<{ ids: Record<string, boolean> }>({ ids: {} });

export async function loadIgnored(id: string) {
  const { api, session } = getCurrent();
  if (!api || !session) return;
  const before = ignoredStore.get().ids[id];
  try {
    const on = await getIgnored(api, session.userId, id);
    // A change made while this was loading wins.
    if (ignoredStore.get().ids[id] === before) mark(id, on);
  } catch (e) {
    console.warn('[ignore] could not load:', e instanceof Error ? e.message : e);
  }
}

/** The change made or read since the list was loaded, otherwise what the list said. */
export const effectiveIgnored = (id: string, base?: boolean): boolean => ignoredStore.get().ids[id] ?? base ?? false;

const mark = (id: string, on: boolean) => ignoredStore.set((s) => ({ ids: { ...s.ids, [id]: on } }));

/** Put back if the server can't be reached. */
export async function toggleIgnored(id: string) {
  const { api, session } = getCurrent();
  if (!api || !session) return;
  const next = !ignoredStore.get().ids[id];
  mark(id, next);
  try {
    await setIgnored(api, session.userId, id, next);
  } catch (e) {
    console.warn('[ignore] failed:', e instanceof Error ? e.message : e);
    mark(id, !next);
  }
}
