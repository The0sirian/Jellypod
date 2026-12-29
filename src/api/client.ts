import { Jellyfin, type Api } from '@jellyfin/sdk';
import { create } from 'axios';
import Constants from 'expo-constants';

/** Without a limit a request to an unreachable server hangs for minutes, and Play waits with it. */
const TIMEOUT_MS = 15_000;
let noAnswer = () => {};
/** Called when a request got no answer at all (sync.ts then checks whether the server is still there). */
export const onNoAnswer = (handler: () => void) => { noAnswer = handler; };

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
  const http = create({ timeout: TIMEOUT_MS });
  http.interceptors.response.use(undefined, (error) => {
    // An error status is an answer: the server is there.
    if (!error.response) noAnswer();
    return Promise.reject(error);
  });
  return createJellyfin(deviceId).createApi(serverUrl, token, http);
}

/** Header value used for raw requests (file downloads) outside the SDK. */
export function authHeader(api: Api): string {
  return api.authorizationHeader;
}
