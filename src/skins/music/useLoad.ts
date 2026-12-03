import { useCallback, useEffect, useState } from 'react';
import { useSession } from '../../auth/SessionContext';
import { downloadStore } from '../../downloads/manager';
import { networkStore } from '../../sync/sync';

/** Loads library data, again after going offline or online, or signing in as someone else. */
export function useLoad<T>(load: () => Promise<T>, key: string) {
  const online = networkStore.use((s) => s.online);
  const user = useSession().session?.userId;
  // Offline the lists are the downloads, so they change when a download finishes or is removed.
  const downloaded = downloadStore.use((s) => (online ? 0 : Object.values(s.rows).filter((r) => r.status === 'done').length));
  const [attempt, setAttempt] = useState(0);
  // What is being listed; another list (or user) must never show this one's data.
  const list = `${key}|${online}|${user}`;
  const wanted = `${list}|${downloaded}|${attempt}`;
  const [result, setResult] = useState<{ list: string; data?: T; error?: string }>({ list: '' });

  useEffect(() => {
    let stale = false;
    load().then(
      (data) => { if (!stale) setResult({ list, data }); },
      (e) => { if (!stale) setResult({ list, error: e instanceof Error ? e.message : String(e) }); },
    );
    return () => { stale = true; };
    // `load` is a new function every render; `wanted` says when it has to run again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const same = result.list === list;
  return { data: same ? result.data : undefined, error: same ? result.error : undefined, reload };
}
