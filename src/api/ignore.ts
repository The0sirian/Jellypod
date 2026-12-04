import type { Api } from '@jellyfin/sdk';
import { BaseItemKind } from '@jellyfin/sdk/lib/generated-client/models/base-item-kind';
import { ItemFilter } from '@jellyfin/sdk/lib/generated-client/models/item-filter';
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api';
import { getUserDataApi } from '@jellyfin/sdk/lib/utils/api/user-data-api';

/** Ignored is the user's "dislike" on the server: set it, or clear the rating again. */
export async function setIgnored(api: Api, userId: string, itemId: string, on: boolean) {
  const userData = getUserDataApi(api);
  if (on) await userData.updateUserItemRating({ itemId, userId, likes: false });
  else await userData.deleteUserItemRating({ itemId, userId });
}

/** The ids of every disliked song, album, artist and genre. */
export async function getIgnoredIds(api: Api, userId: string): Promise<string[]> {
  const res = await getLibraryApi(api).getItems({
    userId,
    recursive: true,
    includeItemTypes: [BaseItemKind.Audio, BaseItemKind.MusicAlbum, BaseItemKind.MusicArtist, BaseItemKind.MusicGenre],
    filters: [ItemFilter.Dislikes],
  });
  return (res.data.Items ?? []).flatMap((i) => (i.Id ? [i.Id] : []));
}
