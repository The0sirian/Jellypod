import { getIgnoredIds, setIgnored } from '../api/ignore';
import { getCurrent } from '../auth/SessionContext';
import { createStore } from '../lib/store';

/** What the server says is ignored, with changes made in the app shown at once. */
export const ignoredStore = createStore<{ ids: Record<string, boolean> }>({ ids: {} });

export async function loadIgnored() {
  const { api, session } = getCurrent();
  if (!api || !session) return;
  try {
    const ids = await getIgnoredIds(api, session.userId);
    ignoredStore.set({ ids: Object.fromEntries(ids.map((id) => [id, true])) });
  } catch (e) {
    console.warn('[ignore] could not load:', e instanceof Error ? e.message : e);
  }
}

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
