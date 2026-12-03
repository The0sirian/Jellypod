import { useEffect, useState } from 'react';
import type { Track } from '../../api/types';
import { imageUrl } from '../../api/urls';
import { getCurrent } from '../../auth/SessionContext';
import { getCachedAlbums } from '../../db/database';
import { imageFileUri } from '../../downloads/manager';
import { networkStore } from '../../sync/sync';

/** The cover of a queued song: the saved file when its album was downloaded, otherwise the server's. */
export function useTrackArt(track: Track | undefined, size: number): string | null {
  const online = networkStore.use((s) => s.online);
  const albumId = track?.albumId;
  const [saved, setSaved] = useState<{ album?: string; uri: string | null }>({ uri: null });
  useEffect(() => {
    let stale = false;
    getCachedAlbums().then((albums) => {
      const file = albums.find((a) => a.id === albumId)?.imageFile;
      if (!stale) setSaved({ album: albumId, uri: file ? imageFileUri(file) : null });
    }).catch(() => {});
    return () => { stale = true; };
  }, [albumId]);
  if (saved.album === albumId && saved.uri) return saved.uri;
  const { session } = getCurrent();
  return online && session && track?.imageItemId ? imageUrl(session, track.imageItemId, size) : null;
}
