import type { Api } from '@jellyfin/sdk';
import React, { useEffect } from 'react';
import { createApi, normaliseServerUrl } from '../api/client';
import { login as apiLogin } from '../api/library';
import type { Session } from '../api/types';
import { clearPageCache } from '../db/database';
import { createStore } from '../lib/store';
import { clearSession, getDeviceId, loadSession, saveSession } from './session';

interface SessionData {
  loading: boolean;
  session: Session | null;
  api: Api | null;
}

/**
 * Session lives in a module store (like the player and downloads), so the player, download
 * manager and sync always read the current session synchronously, outside React.
 */
const sessionStore = createStore<SessionData>({ loading: true, session: null, api: null });

function setCurrentSession(session: Session | null) {
  sessionStore.set({
    loading: false,
    session,
    api: session ? createApi(session.deviceId, session.serverUrl, session.token) : null,
  });
}

/** Non-React access for the player, download manager and sync. */
export const getCurrent = () => {
  const { api, session } = sessionStore.get();
  return { api, session };
};

export async function signIn(server: string, username: string, password: string) {
  const deviceId = await getDeviceId();
  const serverUrl = normaliseServerUrl(server);
  const anon = createApi(deviceId, serverUrl);
  const res = await apiLogin(anon, username, password);
  const s: Session = { serverUrl, deviceId, ...res };
  await saveSession(s);
  setCurrentSession(s);
}

export async function signOut() {
  await clearSession();
  // The saved lists belong to this server and user.
  clearPageCache();
  setCurrentSession(null);
}

/** Kept for menus that call it without importing signOut directly. */
export const sessionActions = { signOut };

/** Loads the saved session once at startup. */
export function SessionProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    loadSession().then(setCurrentSession).catch(() => setCurrentSession(null));
  }, []);
  return <>{children}</>;
}

export function useSession() {
  const loading = sessionStore.use((s) => s.loading);
  const session = sessionStore.use((s) => s.session);
  const api = sessionStore.use((s) => s.api);
  return { loading, session, api, signIn, signOut };
}

/** For screens that only render when signed in. */
export function useAuthed(): { session: Session; api: Api } {
  const { session, api } = useSession();
  if (!session || !api) throw new Error('Not signed in');
  return { session, api };
}
