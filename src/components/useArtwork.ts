import { useEffect, useState } from 'react';
import { imageUrl } from '../api/urls';
import { useSession } from '../auth/SessionContext';
import { getCachedAlbums } from '../db/database';
import { imageFileUri } from '../downloads/manager';
import { networkStore } from '../sync/sync';

/** Prefers the locally saved poster (works offline), falls back to the server URL. */
export function useArtwork(imageItemId?: string, albumId?: string, size = 600): string | undefined {
  const { session } = useSession();
  const online = networkStore.use((s) => s.online);
  // Remember which album the local file belongs to, so a stale result is ignored without resetting state in the effect.
  const [local, setLocal] = useState<{ albumId: string; uri: string } | null>(null);

  useEffect(() => {
    if (!albumId) return;
    let alive = true;
    getCachedAlbums().then((albums) => {
      const a = albums.find((x) => x.id === albumId);
      if (alive && a?.imageFile) setLocal({ albumId, uri: imageFileUri(a.imageFile) });
    });
    return () => { alive = false; };
  }, [albumId]);

  if (local && local.albumId === albumId) return local.uri;
  if (online && session && imageItemId) return imageUrl(session, imageItemId, size);
  return undefined;
}
