import Constants from 'expo-constants';
import type { Session } from './types';

/**
 * Jellyfin 10.11+ rejects `?api_key=` in URLs by default (legacy authorization is off),
 * so every raw request sends the token in the Authorization header instead.
 */
export function authHeaders(s: Session): Record<string, string> {
  const version = Constants.expoConfig?.version ?? '1.0.0';
  return {
    Authorization: `MediaBrowser Client="Jellypod", Device="Jellypod iPhone", DeviceId="${s.deviceId}", Version="${version}", Token="${s.token}"`,
  };
}

/** Direct (original-file) stream. No transcoding: the server sends the file as-is. */
export function streamUrl(s: Session, itemId: string): string {
  return `${s.serverUrl}/Audio/${itemId}/stream?static=true`;
}

/** Original file download endpoint. */
export function downloadUrl(s: Session, itemId: string): string {
  return `${s.serverUrl}/Items/${itemId}/Download`;
}

/** Images don't require authentication in Jellyfin. */
export function imageUrl(s: Session, itemId: string, size = 400): string {
  return `${s.serverUrl}/Items/${itemId}/Images/Primary?maxWidth=${size}&quality=90`;
}
