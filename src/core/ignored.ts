import { getIgnored, setIgnored } from '../api/ignore';
import { getCurrent } from '../auth/SessionContext';
import { createStore } from '../lib/store';
import { cachedIgnored, dropMark, markCached, pendingEdits, saveEdit } from '../sync/edits';
import { networkStore } from '../sync/sync';

/** What the server says is ignored, with changes made in the app shown at once. */
export const ignoredStore = createStore<{ ids: Record<string, boolean> }>({ ids: {} });

export async function loadIgnored(id: string) {
  const { api, session } = getCurrent();
  if (!api || !session) return;
  const before = ignoredStore.get().ids[id];
  try {
    const on = networkStore.get().online ? await getIgnored(api, session.userId, id) : await cachedIgnored(id);
    // A change made while this was loading wins.
    if (ignoredStore.get().ids[id] === before) mark(id, on);
  } catch (e) {
    console.warn('[ignore] could not load:', e instanceof Error ? e.message : e);
  }
}

/** The change made or read since the list was loaded, otherwise what the list said. */
export const effectiveIgnored = (id: string, base?: boolean): boolean => ignoredStore.get().ids[id] ?? base ?? false;

const mark = (id: string, on: boolean) => ignoredStore.set((s) => ({ ids: { ...s.ids, [id]: on } }));

/** Marks still waiting to be sent, shown again after a restart. */
export async function loadPendingIgnored() {
  for (const e of await pendingEdits()) if (e.kind === 'ignore') mark(e.id, e.on);
}

/** Without the server it is kept and sent later. */
export async function toggleIgnored(id: string) {
  const { api, session } = getCurrent();
  if (!api || !session) return;
  const next = !ignoredStore.get().ids[id];
  mark(id, next);
  await markCached('ignored', id, next);
  if (networkStore.get().online) {
    try {
      await setIgnored(api, session.userId, id, next);
      return dropMark('ignore', id);
    } catch (e) {
      console.warn('[ignore] kept for later:', e instanceof Error ? e.message : e);
    }
  }
  await saveEdit({ kind: 'ignore', id, on: next });
}
