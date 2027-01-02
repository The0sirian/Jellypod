import { requireOptionalNativeModule } from 'expo';
import type { AudioSource } from 'expo-audio';

/**
 * The native gapless engine (modules/jellypod-audio), only in the standalone build: it plays downloaded files back to
 * back on one audio node. In Expo Go the module doesn't exist and `nativeGaplessAvailable` is false.
 *
 * NativePlaylist has the same shape as expo-audio's AudioPlaylist for the parts player.ts uses, so the player can run
 * on either one (see `playlist` in player.ts).
 */

interface Subscription { remove(): void }

interface NativeModule {
  add(path: string): void;
  remove(index: number): void;
  clear(): void;
  play(): void;
  pause(): void;
  next(): void;
  skipTo(index: number): void;
  seekTo(seconds: number): void;
  setLoop(mode: string): void;
  setVolume(volume: number): void;
  setTuning(rate: number, cents: number, reverb: boolean): void;
  getCurrentTime(): number;
  isPlaying(): boolean;
  setActive(active: boolean): void;
  setNowPlaying(title: string, artist: string, album: string, artworkUrl: string | null): void;
  addListener(event: 'status' | 'trackChanged' | 'remote' | 'link', listener: (payload: any) => void): Subscription;
  takePendingLink(): string | null;
  reportLink(result: string): void;
  excludeFromBackup(uri: string): void;
  getSystemVolume(): number;
  setSystemVolume(volume: number): Promise<void>;
  setQuickActions(items: { title: string; icon: string; link: string }[]): Promise<void>;
  iconNames(): string[];
  getIcon(): Promise<string | null>;
  setIcon(name: string | null): Promise<void>;
}

const native = requireOptionalNativeModule<NativeModule>('JellypodAudio');

export const nativeGaplessAvailable = native !== null;

interface LockScreenMetadata { title?: string; artist?: string; albumTitle?: string; artworkUrl?: string }

const pathOf = (source: AudioSource): string => {
  const uri = typeof source === 'string' ? source : source && typeof source === 'object' && 'uri' in source ? source.uri : null;
  if (!uri) throw new Error('The gapless engine needs a file');
  return uri;
};

export class NativePlaylist {
  private loopMode: 'none' | 'single' | 'all' = 'none';
  private volumeValue = 1;

  private get module(): NativeModule {
    if (!native) throw new Error('The gapless engine is not available');
    return native;
  }

  get loop() { return this.loopMode; }
  set loop(mode: 'none' | 'single' | 'all') {
    this.loopMode = mode;
    this.module.setLoop(mode);
  }

  get volume() { return this.volumeValue; }
  set volume(v: number) {
    this.volumeValue = v;
    this.module.setVolume(v);
  }

  get currentTime(): number { return this.module.getCurrentTime(); }
  get playing(): boolean { return this.module.isPlaying(); }

  setTuning(rate: number, cents: number, reverb: boolean) { this.module.setTuning?.(rate, cents, reverb); }

  add(source: AudioSource) { this.module.add(pathOf(source)); }
  remove(index: number) { this.module.remove(index); }
  clear() { this.module.clear(); }
  play() { this.module.play(); }
  pause() { this.module.pause(); }
  next() { this.module.next(); }
  skipTo(index: number) { this.module.skipTo(index); }
  async seekTo(seconds: number) { this.module.seekTo(seconds); }

  setActiveForLockScreen(active: boolean, metadata?: LockScreenMetadata) {
    this.module.setActive(active);
    if (active && metadata) this.updateLockScreenMetadata(metadata);
  }

  updateLockScreenMetadata(metadata: LockScreenMetadata) {
    this.module.setNowPlaying(metadata.title ?? '', metadata.artist ?? '', metadata.albumTitle ?? '', metadata.artworkUrl ?? null);
  }

  /** Same event names as AudioPlaylist: 'playlistStatusUpdate' and 'trackChanged'. */
  addListener(event: 'playlistStatusUpdate' | 'trackChanged', listener: (payload: any) => void): Subscription {
    return this.module.addListener(event === 'playlistStatusUpdate' ? 'status' : 'trackChanged', listener);
  }
}

/** Calls the handler with each link a Siri action left behind: one from before the app was up, and later ones. */
export function onSiriLink(handler: (url: string) => void): () => void {
  if (!native?.takePendingLink) return () => {};
  const take = () => {
    const url = native.takePendingLink();
    if (url) handler(url);
  };
  const subscription = native.addListener('link', take);
  take();
  return () => subscription.remove();
}

/** Tells the waiting Siri action what happened. */
export const reportSiriResult = (result: string): void => { native?.reportLink?.(result); };

/** The phone's own volume, 0 to 1 (standalone build only; null in Expo Go, where only the player's volume exists). */
export const getSystemVolume = (): number | null => native?.getSystemVolume?.() ?? null;
export const setSystemVolume = (volume: number): void => { void native?.setSystemVolume(volume); };

/** Keeps a folder out of iCloud backup (standalone build only). */
export const excludeFromBackup = (uri: string): void => {
  try {
    native?.excludeFromBackup?.(uri);
  } catch (e) {
    console.warn('[backup]', e instanceof Error ? e.message : e);
  }
};

/** The home screen quick actions (standalone build only). */
export const setQuickActions = (items: { title: string; icon: string; link: string }[]): void => {
  void native?.setQuickActions?.(items).catch((e) => console.warn('[quick actions]', e instanceof Error ? e.message : e));
};

/** Alternate app icons (standalone build only). null is the default icon. */
export const appIconNames = (): string[] => native?.iconNames?.() ?? [];
export const getAppIcon = async (): Promise<string | null> => (await native?.getIcon?.()) ?? null;
export const setAppIcon = async (name: string | null): Promise<void> => { await native?.setIcon(name); };

/** Next, previous and scrubbing from the lock screen / Control Centre (play and pause are handled natively). */
export function onNativeRemote(handler: (command: 'next' | 'previous' | 'seek', position: number) => void): Subscription | null {
  if (!native) return null;
  return native.addListener('remote', (e) => handler(e.command, e.position ?? 0));
}
