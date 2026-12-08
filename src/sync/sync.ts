import * as Network from 'expo-network';
import { AppState } from 'react-native';
import { markPlayed, reportStopped } from '../api/playback';
import { getCurrent } from '../auth/SessionContext';
import { clearPendingPlay, clearPendingProgress, getPendingPlays, getPendingProgress } from '../db/database';
import { createStore } from '../lib/store';
import { flushEdits } from './edits';
import { settingsStore } from '../core/settings';

/**
 * online is what the app acts on: the phone has a connection, the server answers AND Offline Mode is off. When it is false the app makes
 * no requests at all and only uses downloaded music. deviceOnline is the phone's own connection, wifi whether it is
 * on Wi-Fi (or ethernet) rather than mobile data.
 */
export const networkStore = createStore({ online: true, deviceOnline: true, wifi: true });

/** False when the phone has a connection but the server doesn't answer (away from the home network). */
let serverReachable = true;
let checking = false;
/** The connection changed during a check, so that answer may be about the old one. */
let recheck = false;

/** One small request to the server, only when the connection changes or the app comes to the front. */
export async function checkServer() {
  const { session } = getCurrent();
  if (!session || settingsStore.get().offlineMode || !networkStore.get().deviceOnline) return;
  if (checking) {
    recheck = true;
    return;
  }
  checking = true;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 5000);
  try {
    // Any answer at all means the server is there.
    await fetch(`${session.serverUrl}/System/Info/Public`, { signal: abort.signal });
    serverReachable = true;
  } catch {
    serverReachable = false;
  } finally {
    clearTimeout(timer);
    checking = false;
    update({});
    if (recheck) {
      recheck = false;
      void checkServer();
    } else if (networkStore.get().online) void flushEdits().catch(() => {});
  }
}

function update(patch: { deviceOnline?: boolean; wifi?: boolean }) {
  const before = networkStore.get();
  const deviceOnline = patch.deviceOnline ?? before.deviceOnline;
  const wifi = patch.wifi ?? before.wifi;
  const online = deviceOnline && serverReachable && !settingsStore.get().offlineMode;
  networkStore.set({ online, deviceOnline, wifi });
  if (online && !before.online) void syncPendingProgress();
}

let syncing = false;

/** Sends watch progress recorded while offline (or when a report failed) back to Jellyfin. */
export async function syncPendingProgress() {
  const { api, session } = getCurrent();
  if (!api || !session || syncing || !networkStore.get().online) return;
  syncing = true;
  try {
    await flushEdits();
    for (const p of await getPendingProgress()) {
      try {
        await reportStopped(api, p.item_id, p.position);
        if (p.played) await markPlayed(api, session.userId, p.item_id, new Date(p.updated_at).toISOString());
        await clearPendingProgress(p.item_id, p.updated_at);
      } catch {
        break; // server unreachable; try again next time
      }
    }
    for (const play of await getPendingPlays()) {
      try {
        await markPlayed(api, session.userId, play.item_id, new Date(play.played_at).toISOString());
        await clearPendingPlay(play.id);
      } catch {
        break;
      }
    }
  } finally {
    syncing = false;
  }
}

export function startNetworkWatcher() {
  const apply = (s: Network.NetworkState) => {
    update({
      deviceOnline: !!s.isConnected && s.isInternetReachable !== false,
      wifi: s.type === Network.NetworkStateType.WIFI || s.type === Network.NetworkStateType.ETHERNET,
    });
    void checkServer();
  };
  Network.getNetworkStateAsync().then(apply).catch(() => {});
  const sub = Network.addNetworkStateListener(apply);
  // Turning Offline Mode on or off changes online straight away.
  const unsubscribe = settingsStore.subscribe(() => update({}));
  const app = AppState.addEventListener('change', (state) => { if (state === 'active') void checkServer(); });
  return () => { sub.remove(); app.remove(); unsubscribe(); };
}
