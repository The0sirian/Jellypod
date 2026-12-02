import { Jellyfin, type Api } from '@jellyfin/sdk';
import Constants from 'expo-constants';

/** Device identity sent to Jellyfin. The id is generated once and stored with the session. */
export function createJellyfin(deviceId: string): Jellyfin {
  return new Jellyfin({
    clientInfo: { name: 'Jellypod', version: Constants.expoConfig?.version ?? '1.0.0' },
    deviceInfo: { name: 'Jellypod iPhone', id: deviceId },
  });
}

/** Normalises user input like "192.168.1.10:8096" into "http://192.168.1.10:8096". */
export function normaliseServerUrl(input: string): string {
  let url = input.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(url)) url = `http://${url}`;
  return url;
}

export function createApi(deviceId: string, serverUrl: string, token?: string): Api {
  return createJellyfin(deviceId).createApi(serverUrl, token);
}

/** Header value used for raw requests (file downloads) outside the SDK. */
export function authHeader(api: Api): string {
  return api.authorizationHeader;
}
