import { ActionSheetIOS, Alert } from 'react-native';
import type { Album, Track } from '../../api/types';
import { effectiveFavorite, toggleFavorite } from '../../core/favorites';
import { effectiveIgnored, toggleIgnored } from '../../core/ignored';
import { addTrackToPlaylist, instantMix, newPlaylist, playlistChoices } from '../../core/pages';
import * as library from '../../core/library';
import { busyStore } from '../../core/nav';
import { settingsStore, updateSettings } from '../../core/settings';
import { SLOWED_CHOICES } from '../../core/tuning';
import { nativeGaplessAvailable } from '../../player/nativeGapless';
import { downloadStore, downloadTracks, removeDownload } from '../../downloads/manager';
import { addToQueue, currentTrack, playerStore, playNext, playQueue, setSleep, sleepText } from '../../player/player';
import { networkStore } from '../../sync/sync';

export type MenuTarget = { track: Track } | { album: Album };

const warn = (e: unknown) => console.warn('[menu]', e instanceof Error ? e.message : e);

/** A second sheet with the playlists, the one used last first. */
async function addToPlaylistMenu(track: Track) {
  const playlists = await playlistChoices().catch(() => null);
  if (!playlists) return Alert.alert('Can’t load playlists');
  ActionSheetIOS.showActionSheetWithOptions(
    { title: 'Add to Playlist', options: ['New Playlist…', ...playlists.map((p) => p.name), 'Cancel'], cancelButtonIndex: playlists.length + 1 },
    (i) => {
      if (i === 0) return newPlaylist(track.id, () => {});
      const p = playlists[i - 1];
      if (!p) return;
      let added = false;
      void addTrackToPlaylist(p.id, p.name, track.id, () => { added = true; }).then(() => {
        // The sheet is gone by now, so a failure has to say so itself.
        if (!added && busyStore.get().key === `add:${p.id}:failed`) Alert.alert('Couldn’t add to the playlist');
      });
    },
  );
}

function sleepMenu() {
  const choices = [0, 15, 30, 45, 60, 'song'] as const;
  ActionSheetIOS.showActionSheetWithOptions(
    {
      title: `Sleep Timer: ${sleepText(playerStore.get().sleep)}`,
      options: ['Off', '15 minutes', '30 minutes', '45 minutes', '60 minutes', 'End of Song', 'Cancel'],
      cancelButtonIndex: choices.length,
    },
    (i) => { if (i < choices.length) setSleep(choices[i]); },
  );
}

function slowedMenu() {
  const { slowedPercent, slowedReverb } = settingsStore.get();
  const options = SLOWED_CHOICES.map((p) => (p ? `${p}% slower` : 'Off'));
  if (slowedPercent) options.push(slowedReverb ? 'Turn Reverb Off' : 'Turn Reverb On');
  ActionSheetIOS.showActionSheetWithOptions(
    { title: `Slowed Mode: ${slowedPercent ? `${slowedPercent}%` : 'Off'}`, options: [...options, 'Cancel'], cancelButtonIndex: options.length },
    (i) => {
      if (i < SLOWED_CHOICES.length) updateSettings({ slowedPercent: SLOWED_CHOICES[i] });
      else if (i < options.length) updateSettings({ slowedReverb: !slowedReverb });
    },
  );
}

/** The ⋯ and long-press menu of a song or an album. */
export function showItemMenu(target: MenuTarget) {
  const item = 'track' in target ? target.track : target.album;
  const songs = async (): Promise<Track[]> => ('track' in target ? [target.track] : (await library.album(target.album.id)).tracks);
  const rows = downloadStore.get().rows;
  const downloaded = 'track' in target
    ? !!rows[target.track.id]
    : Object.values(rows).some((r) => r.album_id === target.album.id);
  const favorite = effectiveFavorite(item.id, item.favorite);

  const actions: { label: string; destructive?: boolean; run: () => unknown }[] = [
    {
      label: 'Play Next',
      run: async () => {
        const list = await songs();
        if (playerStore.get().index < 0) return playQueue(list, 0);
        // Each goes straight after the playing song, so the last one is added first.
        for (const t of [...list].reverse()) await playNext(t);
      },
    },
    {
      label: 'Add to Queue',
      run: async () => {
        const list = await songs();
        if (playerStore.get().index < 0) return playQueue(list, 0);
        for (const t of list) await addToQueue(t);
      },
    },
  ];
  if ('track' in target) actions.push({ label: 'Add to Playlist…', run: () => addToPlaylistMenu(target.track) });
  actions.push({ label: 'Instant Mix', run: () => instantMix(item.id) });
  actions.push({ label: effectiveIgnored(item.id, item.ignored) ? 'Stop Ignoring' : 'Ignore', run: () => toggleIgnored(item.id) });
  actions.push({ label: favorite ? 'Unfavourite' : 'Favourite', run: () => toggleFavorite(item.id, item.favorite) });
  if (downloaded) {
    actions.push({
      label: 'Remove Download', destructive: true,
      run: async () => {
        const ids = 'track' in target
          ? [target.track.id]
          : Object.values(downloadStore.get().rows).filter((r) => r.album_id === target.album.id).map((r) => r.item_id);
        for (const id of ids) await removeDownload(id);
      },
    });
  // Downloading needs the server.
  } else if (networkStore.get().online) {
    actions.push({
      label: 'Download',
      run: async () => {
        if ('album' in target) {
          const { album, tracks } = await library.album(target.album.id);
          return downloadTracks(album, tracks);
        }
        // The album is saved with the song, so it can be browsed offline.
        const album = target.track.albumId ? (await library.album(target.track.albumId)).album : null;
        return downloadTracks(album, [target.track]);
      },
    });
  }

  // Offered on the song that is playing.
  if ('track' in target && currentTrack()?.id === target.track.id) {
    if (!nativeGaplessAvailable || settingsStore.get().gaplessEngine) actions.push({ label: 'Slowed Mode…', run: slowedMenu });
    actions.push({ label: 'Sleep Timer…', run: sleepMenu });
  }

  const destructive = actions.findIndex((a) => a.destructive);
  ActionSheetIOS.showActionSheetWithOptions(
    {
      title: item.name,
      options: [...actions.map((a) => a.label), 'Cancel'],
      cancelButtonIndex: actions.length,
      destructiveButtonIndex: destructive < 0 ? undefined : destructive,
    },
    (i) => { void Promise.resolve(actions[i]?.run()).catch(warn); },
  );
}
