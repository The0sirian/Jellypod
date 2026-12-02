import * as SecureStore from 'expo-secure-store';
import type { Session } from '../api/types';

const SESSION_KEY = 'jellypod.session';
const DEVICE_KEY = 'jellypod.deviceId';

export async function getDeviceId(): Promise<string> {
  let id = await SecureStore.getItemAsync(DEVICE_KEY);
  if (!id) {
    id = 'jellypod-' + Array.from({ length: 24 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    await SecureStore.setItemAsync(DEVICE_KEY, id);
  }
  return id;
}

export async function loadSession(): Promise<Session | null> {
  const raw = await SecureStore.getItemAsync(SESSION_KEY);
  return raw ? (JSON.parse(raw) as Session) : null;
}

export async function saveSession(s: Session) {
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(s));
}

export async function clearSession() {
  await SecureStore.deleteItemAsync(SESSION_KEY);
}
